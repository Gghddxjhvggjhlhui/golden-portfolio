import crypto from 'node:crypto';

export const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';

export interface GmailOAuthStatus {
  configured: boolean;
  enabled: boolean;
  source: 'oauth_admin' | 'oauth_env_refresh' | 'none';
  connectedEmail: string | null;
  recipientEmail: string | null;
  hasAccessToken: boolean;
  tokenExpiresAt: string | null;
  tokenExpired: boolean;
  connectionStatus: 'connected' | 'expired' | 'error' | 'not_configured';
  lastVerifiedAt: string | null;
  lastTestSentAt: string | null;
  lastTestMessageId: string | null;
  lastError: string | null;
}

export interface ConnectionCheckReport {
  connected: boolean;
  message: string;
  errorDetail: string | null;
  status: GmailOAuthStatus;
}

export interface EmailDeliveryResult {
  messageId: string;
  recipientEmail: string;
  sentAt: string;
}

export interface InquiryNotificationPayload {
  inquiryId: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  senderUid?: string;
}

interface SealedOAuthToken {
  connectedEmail: string;
  recipientEmail: string;
  enabled: boolean;
  expiresAt: number;
  encryptedToken: string;
  iv: string;
  authTag: string;
}

interface EnvRefreshConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  recipientEmail: string | null;
}

interface GoogleTokenInfoResponse {
  email?: unknown;
  email_verified?: unknown;
  scope?: unknown;
  expires_in?: unknown;
  error_description?: unknown;
}

interface GoogleOAuthRefreshResponse {
  access_token?: unknown;
  expires_in?: unknown;
  scope?: unknown;
  error?: unknown;
  error_description?: unknown;
}

interface GmailSendApiResponse {
  id?: unknown;
  threadId?: unknown;
  error?: {
    code?: unknown;
    message?: unknown;
    status?: unknown;
  };
}

export type FetchLike = typeof fetch;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GMAIL_SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';

export function isValidEmailAddress(value: string): boolean {
  const trimmed = value.trim();
  return (
    trimmed.length >= 5 &&
    trimmed.length <= 254 &&
    !/[\r\n]/.test(trimmed) &&
    EMAIL_PATTERN.test(trimmed)
  );
}

export function sanitizeHeaderText(value: string, maxLength = 200): string {
  return value.replace(/[\r\n\0]+/g, ' ').trim().slice(0, maxLength);
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function encodeMimeHeaderUtf8(value: string): string {
  const clean = sanitizeHeaderText(value, 200);
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

function buildRawMimeMessage(params: {
  fromEmail: string;
  toEmail: string;
  replyToEmail?: string;
  subject: string;
  textBody: string;
  htmlBody: string;
}): string {
  const boundary = `portfolio_${crypto.randomBytes(12).toString('hex')}`;
  const headers: string[] = [
    `From: ${encodeMimeHeaderUtf8('Golden Kumar Portfolio')} <${sanitizeHeaderText(params.fromEmail, 254)}>`,
    `To: ${sanitizeHeaderText(params.toEmail, 254)}`,
  ];

  if (params.replyToEmail && isValidEmailAddress(params.replyToEmail)) {
    headers.push(`Reply-To: ${sanitizeHeaderText(params.replyToEmail, 254)}`);
  }

  headers.push(
    `Subject: ${encodeMimeHeaderUtf8(params.subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(params.textBody, 'utf8').toString('base64'),
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(params.htmlBody, 'utf8').toString('base64'),
    '',
    `--${boundary}--`
  );

  return Buffer.from(headers.join('\r\n'), 'utf8').toString('base64url');
}

export class GmailOAuthService {
  private readonly encryptionKey: Buffer;
  private readonly fetchImpl: FetchLike;
  private sealedAdminOAuth: SealedOAuthToken | null = null;
  private sealedEnvOAuth: SealedOAuthToken | null = null;
  private envEnabled = true;
  private envRecipientOverride: string | null = null;
  private lastVerifiedAt: string | null = null;
  private lastTestSentAt: string | null = null;
  private lastTestMessageId: string | null = null;
  private lastError: string | null = null;
  private lastExplicitError = false;

  constructor(signingSecret: string, fetchImpl: FetchLike = fetch) {
    this.encryptionKey = crypto.scryptSync(signingSecret, 'portfolio-gmail-oauth-v2', 32);
    this.fetchImpl = fetchImpl;
  }

  private sealToken(plaintext: string): {
    encryptedToken: string;
    iv: string;
    authTag: string;
  } {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return {
      encryptedToken: encrypted.toString('base64'),
      iv: iv.toString('base64'),
      authTag: authTag.toString('base64'),
    };
  }

  private unsealToken(sealed: SealedOAuthToken): string {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      this.encryptionKey,
      Buffer.from(sealed.iv, 'base64')
    );
    decipher.setAuthTag(Buffer.from(sealed.authTag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(sealed.encryptedToken, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }

  private readEnvRefreshConfig(): EnvRefreshConfig | null {
    const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() || '';
    const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() || '';
    const refreshToken = process.env.GOOGLE_OAUTH_REFRESH_TOKEN?.trim() || '';
    if (!clientId || !clientSecret || !refreshToken) {
      return null;
    }
    const rawRecipient = process.env.GMAIL_NOTIFICATION_TO?.trim() || '';
    return {
      clientId,
      clientSecret,
      refreshToken,
      recipientEmail: isValidEmailAddress(rawRecipient) ? rawRecipient : null,
    };
  }

  private async inspectAccessToken(accessToken: string): Promise<{
    email: string;
    expiresInSeconds: number;
  }> {
    const response = await this.fetchImpl(TOKENINFO_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ access_token: accessToken }).toString(),
    });

    const data = (await response.json()) as GoogleTokenInfoResponse;
    if (!response.ok) {
      throw new Error(
        typeof data.error_description === 'string' && data.error_description
          ? `Google OAuth token is invalid or expired (${data.error_description}).`
          : 'Google OAuth token is invalid or expired. Click Connect Gmail to authorize again.'
      );
    }

    const email = typeof data.email === 'string' ? data.email.trim() : '';
    const emailVerified = data.email_verified === true || data.email_verified === 'true';
    if (!email || !emailVerified || !isValidEmailAddress(email)) {
      throw new Error(
        'Google OAuth token does not carry a verified Gmail address.'
      );
    }

    const scopes =
      typeof data.scope === 'string' ? data.scope.split(/\s+/).filter(Boolean) : [];
    const hasSendScope =
      scopes.includes(GMAIL_SEND_SCOPE) ||
      scopes.includes('https://mail.google.com/') ||
      scopes.includes('https://www.googleapis.com/auth/gmail.modify') ||
      scopes.includes('https://www.googleapis.com/auth/gmail.compose');

    if (!hasSendScope) {
      throw new Error(
        'Gmail send permission (gmail.send) was not granted. Please authorize Gmail sending access and try again.'
      );
    }

    const expiresInSeconds = Math.max(60, Number(data.expires_in) || 3500);
    return { email, expiresInSeconds };
  }

  private async refreshFromEnvConfig(envConfig: EnvRefreshConfig): Promise<{
    accessToken: string;
    connectedEmail: string;
    recipientEmail: string;
    enabled: boolean;
  }> {
    const now = Date.now();
    if (this.sealedEnvOAuth && now < this.sealedEnvOAuth.expiresAt - 30_000) {
      return {
        accessToken: this.unsealToken(this.sealedEnvOAuth),
        connectedEmail: this.sealedEnvOAuth.connectedEmail,
        recipientEmail:
          this.envRecipientOverride ||
          envConfig.recipientEmail ||
          this.sealedEnvOAuth.connectedEmail,
        enabled: this.envEnabled,
      };
    }

    const response = await this.fetchImpl(OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: envConfig.clientId,
        client_secret: envConfig.clientSecret,
        refresh_token: envConfig.refreshToken,
        grant_type: 'refresh_token',
      }).toString(),
    });

    const data = (await response.json()) as GoogleOAuthRefreshResponse;
    if (!response.ok || typeof data.access_token !== 'string' || !data.access_token) {
      throw new Error(
        typeof data.error_description === 'string'
          ? `Failed to refresh Google OAuth token: ${data.error_description}`
          : 'Failed to refresh backend Google OAuth token.'
      );
    }

    const { email, expiresInSeconds } = await this.inspectAccessToken(data.access_token);
    const recipientEmail = this.envRecipientOverride || envConfig.recipientEmail || email;
    const sealed = this.sealToken(data.access_token);
    this.sealedEnvOAuth = {
      connectedEmail: email,
      recipientEmail,
      enabled: this.envEnabled,
      expiresAt: now + expiresInSeconds * 1000,
      ...sealed,
    };

    return {
      accessToken: data.access_token,
      connectedEmail: email,
      recipientEmail,
      enabled: this.envEnabled,
    };
  }

  private async resolveUsableAccessToken(): Promise<{
    accessToken: string;
    connectedEmail: string;
    recipientEmail: string;
    enabled: boolean;
  }> {
    const now = Date.now();
    if (this.sealedAdminOAuth) {
      if (now >= this.sealedAdminOAuth.expiresAt - 15_000) {
        this.lastExplicitError = true;
        this.lastError =
          'Gmail OAuth session expired. Click Connect Gmail to reauthorize.';
        throw new Error(this.lastError);
      }
      return {
        accessToken: this.unsealToken(this.sealedAdminOAuth),
        connectedEmail: this.sealedAdminOAuth.connectedEmail,
        recipientEmail: this.sealedAdminOAuth.recipientEmail,
        enabled: this.sealedAdminOAuth.enabled,
      };
    }

    const envConfig = this.readEnvRefreshConfig();
    if (envConfig) {
      return this.refreshFromEnvConfig(envConfig);
    }

    throw new Error('Gmail is not connected yet. Click Connect Gmail in Admin Email Settings.');
  }

  public getPublicStatus(): GmailOAuthStatus {
    const now = Date.now();

    if (this.sealedAdminOAuth) {
      const expired = now >= this.sealedAdminOAuth.expiresAt - 15_000;
      const connectionStatus: GmailOAuthStatus['connectionStatus'] = expired
        ? 'expired'
        : this.lastExplicitError
        ? 'error'
        : 'connected';

      return {
        configured: true,
        enabled: this.sealedAdminOAuth.enabled,
        source: 'oauth_admin',
        connectedEmail: this.sealedAdminOAuth.connectedEmail,
        recipientEmail: this.sealedAdminOAuth.recipientEmail,
        hasAccessToken: !expired,
        tokenExpiresAt: new Date(this.sealedAdminOAuth.expiresAt).toISOString(),
        tokenExpired: expired,
        connectionStatus,
        lastVerifiedAt: this.lastVerifiedAt,
        lastTestSentAt: this.lastTestSentAt,
        lastTestMessageId: this.lastTestMessageId,
        lastError: expired
          ? 'Gmail OAuth access token expired. Click Connect Gmail to reconnect.'
          : this.lastError,
      };
    }

    const envConfig = this.readEnvRefreshConfig();
    if (envConfig) {
      const connectedEmail = this.sealedEnvOAuth?.connectedEmail ?? null;
      const recipientEmail =
        this.envRecipientOverride || envConfig.recipientEmail || connectedEmail;
      const hasLiveVerifiedToken =
        Boolean(this.sealedEnvOAuth) &&
        Boolean(this.lastVerifiedAt) &&
        !this.lastExplicitError;

      return {
        configured: true,
        enabled: this.envEnabled,
        source: 'oauth_env_refresh',
        connectedEmail,
        recipientEmail,
        hasAccessToken: hasLiveVerifiedToken,
        tokenExpiresAt: this.sealedEnvOAuth
          ? new Date(this.sealedEnvOAuth.expiresAt).toISOString()
          : null,
        tokenExpired: false,
        connectionStatus: this.lastExplicitError
          ? 'error'
          : hasLiveVerifiedToken
          ? 'connected'
          : 'not_configured',
        lastVerifiedAt: this.lastVerifiedAt,
        lastTestSentAt: this.lastTestSentAt,
        lastTestMessageId: this.lastTestMessageId,
        lastError: this.lastError,
      };
    }

    return {
      configured: false,
      enabled: false,
      source: 'none',
      connectedEmail: null,
      recipientEmail: null,
      hasAccessToken: false,
      tokenExpiresAt: null,
      tokenExpired: false,
      connectionStatus: this.lastError ? 'error' : 'not_configured',
      lastVerifiedAt: null,
      lastTestSentAt: null,
      lastTestMessageId: null,
      lastError: this.lastError,
    };
  }

  public async connectWithAccessToken(input: {
    accessToken: string;
    recipientEmail?: string;
    enabled?: boolean;
  }): Promise<GmailOAuthStatus> {
    const token = input.accessToken.trim();
    if (!token || token.length > 4096) {
      throw new Error('A valid Google OAuth access token is required.');
    }

    try {
      const { email, expiresInSeconds } = await this.inspectAccessToken(token);
      const targetRecipient = input.recipientEmail?.trim() || email;
      if (!isValidEmailAddress(targetRecipient)) {
        throw new Error('Please enter a valid notification recipient email address.');
      }

      const enabled = input.enabled !== undefined ? Boolean(input.enabled) : true;
      const sealed = this.sealToken(token);
      const now = Date.now();

      this.sealedAdminOAuth = {
        connectedEmail: email,
        recipientEmail: targetRecipient,
        enabled,
        expiresAt: now + expiresInSeconds * 1000,
        ...sealed,
      };
      this.lastVerifiedAt = new Date(now).toISOString();
      this.lastTestSentAt = null;
      this.lastTestMessageId = null;
      this.lastError = null;
      this.lastExplicitError = false;

      return this.getPublicStatus();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to verify Gmail OAuth connection.';
      this.lastError = message;
      this.lastExplicitError = true;
      throw new Error(message);
    }
  }

  public updatePreferences(input: {
    recipientEmail?: string;
    enabled?: boolean;
  }): GmailOAuthStatus {
    if (this.sealedAdminOAuth) {
      if (input.recipientEmail !== undefined) {
        const trimmed = input.recipientEmail.trim() || this.sealedAdminOAuth.connectedEmail;
        if (!isValidEmailAddress(trimmed)) {
          throw new Error('Please enter a valid notification recipient email address.');
        }
        this.sealedAdminOAuth.recipientEmail = trimmed;
      }
      if (input.enabled !== undefined) {
        this.sealedAdminOAuth.enabled = Boolean(input.enabled);
      }
      return this.getPublicStatus();
    }

    const envConfig = this.readEnvRefreshConfig();
    if (envConfig) {
      if (input.recipientEmail !== undefined) {
        const trimmed = input.recipientEmail.trim();
        if (trimmed && !isValidEmailAddress(trimmed)) {
          throw new Error('Please enter a valid notification recipient email address.');
        }
        this.envRecipientOverride = trimmed || null;
      }
      if (input.enabled !== undefined) {
        this.envEnabled = Boolean(input.enabled);
      }
      return this.getPublicStatus();
    }

    throw new Error('Connect a Gmail account first before saving email preferences.');
  }

  public async verifyConnectionReport(): Promise<ConnectionCheckReport> {
    try {
      const { accessToken } = await this.resolveUsableAccessToken();
      const { email, expiresInSeconds } = await this.inspectAccessToken(accessToken);
      const now = Date.now();
      if (this.sealedAdminOAuth) {
        this.sealedAdminOAuth.expiresAt = now + expiresInSeconds * 1000;
      }
      this.lastVerifiedAt = new Date(now).toISOString();
      this.lastError = null;
      this.lastExplicitError = false;
      const status = this.getPublicStatus();
      const minutesRemaining = Math.max(1, Math.round(expiresInSeconds / 60));
      return {
        connected: true,
        message: `Connected — Verified active Gmail OAuth 2.0 token for ${email} (gmail.send scope active, ~${minutesRemaining} min remaining).`,
        errorDetail: null,
        status,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Gmail OAuth connection check failed.';
      const isNotConfigured = !this.sealedAdminOAuth && !this.readEnvRefreshConfig();
      if (isNotConfigured) {
        this.lastError = null;
        this.lastExplicitError = false;
      } else {
        this.lastError = message;
        this.lastExplicitError = true;
      }
      const status = this.getPublicStatus();
      return {
        connected: false,
        message: isNotConfigured
          ? 'Not Connected — No Gmail OAuth 2.0 account is authorized on the backend yet. Click Connect Gmail to sign in and authorize.'
          : `Not Connected — ${message}`,
        errorDetail: message,
        status,
      };
    }
  }

  public async verifyCurrentConnection(): Promise<GmailOAuthStatus> {
    const report = await this.verifyConnectionReport();
    if (!report.connected) {
      throw new Error(report.errorDetail || report.message);
    }
    return report.status;
  }

  public disconnect(): GmailOAuthStatus {
    this.sealedAdminOAuth = null;
    this.sealedEnvOAuth = null;
    this.envRecipientOverride = null;
    this.lastVerifiedAt = null;
    this.lastTestSentAt = null;
    this.lastTestMessageId = null;
    this.lastError = null;
    this.lastExplicitError = false;
    return this.getPublicStatus();
  }

  private async deliverViaGmailApi(params: {
    accessToken: string;
    fromEmail: string;
    toEmail: string;
    replyToEmail?: string;
    subject: string;
    textBody: string;
    htmlBody: string;
  }): Promise<{ messageId: string }> {
    const raw = buildRawMimeMessage(params);
    const response = await this.fetchImpl(GMAIL_SEND_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw }),
    });

    const rawText = await response.text();
    let payload: GmailSendApiResponse = {};
    try {
      payload = rawText ? (JSON.parse(rawText) as GmailSendApiResponse) : {};
    } catch {
      payload = {};
    }

    if (!response.ok) {
      if (response.status === 401) {
        if (this.sealedAdminOAuth) {
          this.sealedAdminOAuth.expiresAt = Date.now() - 1000;
        }
        throw new Error(
          'Gmail OAuth token expired or was revoked (HTTP 401). Click Connect Gmail to reauthorize.'
        );
      }
      if (response.status === 403) {
        const apiDetail = payload.error?.message ? String(payload.error.message) : rawText;
        throw new Error(
          apiDetail
            ? `Gmail API permission error (HTTP 403): ${apiDetail}`
            : 'Gmail API denied permission to send email (HTTP 403). Verify Gmail API is enabled in Google Cloud Console and gmail.send consent was granted.'
        );
      }
      throw new Error(
        payload.error?.message
          ? `Gmail API error (HTTP ${response.status}): ${String(payload.error.message)}`
          : `Gmail API returned HTTP ${response.status} while sending email.`
      );
    }

    return {
      messageId: typeof payload.id === 'string' && payload.id ? payload.id : 'sent',
    };
  }

  public async sendTestEmail(overrideRecipient?: string): Promise<EmailDeliveryResult> {
    try {
      const { accessToken, connectedEmail, recipientEmail } =
        await this.resolveUsableAccessToken();
      const targetRecipient = overrideRecipient?.trim() || recipientEmail;
      if (!isValidEmailAddress(targetRecipient)) {
        throw new Error('Please provide a valid test recipient email address.');
      }

      const sentAt = new Date().toISOString();
      const subject = 'Portfolio Gmail OAuth 2.0 Test — Verified';
      const textBody = [
        'Golden Kumar Portfolio — Gmail OAuth 2.0 Test',
        '',
        'Your Gmail OAuth 2.0 integration is connected and delivering emails via Gmail API.',
        `Authorized Account: ${connectedEmail}`,
        `Notification Recipient: ${targetRecipient}`,
        `Sent At (UTC): ${sentAt}`,
      ].join('\n');

      const htmlBody = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #0B0F17; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #E2E8F0; border-radius: 12px;">
          <p style="font-size: 12px; font-weight: 600; color: #2563EB; text-transform: uppercase; letter-spacing: 0.06em; margin: 0 0 8px;">Portfolio OAuth 2.0 Verification</p>
          <h2 style="font-size: 20px; margin: 0 0 12px;">Gmail OAuth Test Email Delivered</h2>
          <p style="font-size: 14px; line-height: 1.6; color: #334155; margin: 0 0 16px;">
            Your backend Gmail API connection via Google OAuth 2.0 is active and ready to deliver real-time alerts when new inquiries are saved in Firestore.
          </p>
          <div style="background: #F7F8FA; border: 1px solid #E2E8F0; border-radius: 8px; padding: 14px; font-size: 13px; color: #334155;">
            <div><strong>Connected Gmail:</strong> ${escapeHtml(connectedEmail)}</div>
            <div style="margin-top: 4px;"><strong>Recipient:</strong> ${escapeHtml(targetRecipient)}</div>
            <div style="margin-top: 4px;"><strong>Timestamp:</strong> ${escapeHtml(sentAt)}</div>
          </div>
        </div>
      `;

      const { messageId } = await this.deliverViaGmailApi({
        accessToken,
        fromEmail: connectedEmail,
        toEmail: targetRecipient,
        subject,
        textBody,
        htmlBody,
      });

      this.lastVerifiedAt = sentAt;
      this.lastTestSentAt = sentAt;
      this.lastTestMessageId = messageId;
      this.lastError = null;
      this.lastExplicitError = false;

      return {
        messageId,
        recipientEmail: targetRecipient,
        sentAt,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to deliver Gmail OAuth test email.';
      const isNotConfigured = !this.sealedAdminOAuth && !this.readEnvRefreshConfig();
      if (isNotConfigured) {
        this.lastError = null;
        this.lastExplicitError = false;
      } else {
        this.lastError = message;
        this.lastExplicitError = true;
      }
      throw new Error(message);
    }
  }

  public async sendInquiryNotification(
    inquiry: InquiryNotificationPayload
  ): Promise<{ delivered: boolean; skipped?: boolean; reason?: string; result?: EmailDeliveryResult }> {
    let creds: {
      accessToken: string;
      connectedEmail: string;
      recipientEmail: string;
      enabled: boolean;
    };

    try {
      creds = await this.resolveUsableAccessToken();
    } catch (error) {
      return {
        delivered: false,
        skipped: true,
        reason:
          error instanceof Error
            ? error.message
            : 'Gmail OAuth is not connected in Admin Email Settings yet.',
      };
    }

    if (!creds.enabled) {
      return {
        delivered: false,
        skipped: true,
        reason: 'Gmail notifications are currently paused in Admin Email Settings.',
      };
    }

    const safeName = sanitizeHeaderText(inquiry.name, 100);
    const safeEmail = sanitizeHeaderText(inquiry.email, 254);
    const safeSubject = sanitizeHeaderText(inquiry.subject, 150);
    const safeInquiryId = sanitizeHeaderText(inquiry.inquiryId, 128);
    const sentAt = new Date().toISOString();

    const textBody = [
      'New Contact Inquiry Saved to Firestore',
      '',
      `Name: ${safeName}`,
      `Email: ${safeEmail}`,
      `Subject: ${safeSubject}`,
      `Inquiry ID: ${safeInquiryId}`,
      `Received (UTC): ${sentAt}`,
      '',
      'Message:',
      inquiry.message.trim(),
    ].join('\n');

    const htmlBody = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #0B0F17; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #E2E8F0; border-radius: 12px;">
        <p style="font-size: 12px; font-weight: 600; color: #2563EB; text-transform: uppercase; letter-spacing: 0.06em; margin: 0 0 8px;">New Firestore Contact Inquiry</p>
        <h2 style="font-size: 20px; margin: 0 0 16px;">${escapeHtml(safeSubject)}</h2>
        <div style="background: #F7F8FA; border: 1px solid #E2E8F0; border-radius: 8px; padding: 14px; font-size: 13px; color: #334155; margin-bottom: 16px;">
          <div><strong>From:</strong> ${escapeHtml(safeName)} (${escapeHtml(safeEmail)})</div>
          <div style="margin-top: 4px;"><strong>Inquiry ID:</strong> ${escapeHtml(safeInquiryId)}</div>
          <div style="margin-top: 4px;"><strong>Received:</strong> ${escapeHtml(sentAt)}</div>
        </div>
        <div style="font-size: 14px; line-height: 1.65; color: #1E293B; white-space: pre-line; border-top: 1px solid #E2E8F0; padding-top: 14px;">
          ${escapeHtml(inquiry.message.trim())}
        </div>
      </div>
    `;

    try {
      const { messageId } = await this.deliverViaGmailApi({
        accessToken: creds.accessToken,
        fromEmail: creds.connectedEmail,
        toEmail: creds.recipientEmail,
        replyToEmail: safeEmail,
        subject: `New Portfolio Inquiry: ${safeSubject}`,
        textBody,
        htmlBody,
      });

      this.lastVerifiedAt = sentAt;
      this.lastError = null;
      this.lastExplicitError = false;

      return {
        delivered: true,
        result: {
          messageId,
          recipientEmail: creds.recipientEmail,
          sentAt,
        },
      };
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to send Gmail OAuth notification for this inquiry.';
      this.lastError = message;
      this.lastExplicitError = true;
      throw new Error(message);
    }
  }
}
