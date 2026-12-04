import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  GmailOAuthService,
  isValidEmailAddress,
  type FetchLike,
} from './server-gmail.ts';

interface AdminSessionPayload {
  role: 'admin';
  jti: string;
  iat: number;
  exp: number;
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

export interface VerifiedFirebaseCaller {
  uid: string;
  email?: string;
  emailVerified: boolean;
}

export interface ApiAppOptions {
  gmailFetch?: FetchLike;
  verifyFirebaseIdToken?: (idToken: string) => Promise<VerifiedFirebaseCaller | null>;
}

const SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 10;
const NOTIFY_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const NOTIFY_RATE_LIMIT_MAX_ATTEMPTS = 10;
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const INQUIRY_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

// Classroom demo salted scrypt digest used only when ADMIN_PASSWORD is not configured in environment
const DEMO_ADMIN_SALT = '9b3eafaff6bca2f76c07c6cc1ae55e48';
const DEMO_ADMIN_HASH =
  '192dd2e4e0ee137c3abfeec010c60fb252245aa7af06d447b119c3123501e6b38acde0c077004dee556c53ae4376c28a5b44f85b101f846aef8f2500497af4b6';

const SESSION_SIGNING_KEY =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const revokedTokenIds = new Map<string, number>();
const failedLoginAttempts = new Map<string, RateLimitEntry>();
const inquiryNotifyAttempts = new Map<string, RateLimitEntry>();

let cachedFirebaseProjectId: string | null = null;
let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

function getFirebaseProjectId(): string {
  if (cachedFirebaseProjectId) return cachedFirebaseProjectId;
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: unknown };
    if (typeof raw.projectId === 'string' && raw.projectId.trim().length > 0) {
      cachedFirebaseProjectId = raw.projectId.trim();
      return cachedFirebaseProjectId;
    }
  } catch {
    // Fallback below if config cannot be read
  }
  return '';
}

async function fetchFirebasePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && cachedCerts.expiresAt > now) {
    return cachedCerts.certs;
  }
  const response = await fetch(FIREBASE_CERTS_URL);
  if (!response.ok) {
    throw new Error('Unable to fetch Google public certificates for token verification.');
  }
  const certs = (await response.json()) as Record<string, string>;
  const cacheControl = response.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 60 * 60 * 1000;
  cachedCerts = {
    certs,
    expiresAt: now + maxAgeMs,
  };
  return certs;
}

async function defaultVerifyFirebaseIdToken(
  idToken: string
): Promise<VerifiedFirebaseCaller | null> {
  const projectId = getFirebaseProjectId();
  if (!projectId) return null;

  const segments = idToken.split('.');
  if (segments.length !== 3) return null;

  const [headerB64, payloadB64, signatureB64] = segments;
  if (!headerB64 || !payloadB64 || !signatureB64) return null;

  try {
    const header = JSON.parse(
      Buffer.from(headerB64, 'base64url').toString('utf8')
    ) as { alg?: unknown; kid?: unknown };
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
      return null;
    }

    let certs = await fetchFirebasePublicCerts(false);
    let certPem = certs[header.kid];
    if (!certPem) {
      certs = await fetchFirebasePublicCerts(true);
      certPem = certs[header.kid];
    }
    if (!certPem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();

    const isValidSig = verifier.verify(certPem, Buffer.from(signatureB64, 'base64url'));
    if (!isValidSig) return null;

    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as {
      aud?: unknown;
      iss?: unknown;
      sub?: unknown;
      exp?: unknown;
      iat?: unknown;
      email?: unknown;
      email_verified?: unknown;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (
      payload.aud !== projectId ||
      payload.iss !== `https://securetoken.google.com/${projectId}` ||
      typeof payload.sub !== 'string' ||
      payload.sub.length === 0 ||
      payload.sub.length > 128 ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec ||
      typeof payload.iat !== 'number' ||
      payload.iat > nowSec + 300
    ) {
      return null;
    }

    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      emailVerified: payload.email_verified === true,
    };
  } catch {
    return null;
  }
}

function pruneMaps(now: number): void {
  for (const [jti, exp] of revokedTokenIds.entries()) {
    if (exp <= now) {
      revokedTokenIds.delete(jti);
    }
  }
  for (const [ip, entry] of failedLoginAttempts.entries()) {
    if (entry.resetAt <= now) {
      failedLoginAttempts.delete(ip);
    }
  }
  for (const [key, entry] of inquiryNotifyAttempts.entries()) {
    if (entry.resetAt <= now) {
      inquiryNotifyAttempts.delete(key);
    }
  }
}

function verifyAdminPassword(candidate: string): boolean {
  const configuredPassword = process.env.ADMIN_PASSWORD?.trim();
  if (configuredPassword && configuredPassword.length > 0) {
    const dynamicSalt = crypto.randomBytes(16).toString('hex');
    const candidateHash = crypto.scryptSync(candidate, dynamicSalt, 64);
    const expectedHash = crypto.scryptSync(configuredPassword, dynamicSalt, 64);
    return crypto.timingSafeEqual(candidateHash, expectedHash);
  }

  const candidateHash = crypto.scryptSync(candidate, DEMO_ADMIN_SALT, 64);
  const expectedHash = Buffer.from(DEMO_ADMIN_HASH, 'hex');
  return (
    candidateHash.length === expectedHash.length &&
    crypto.timingSafeEqual(candidateHash, expectedHash)
  );
}

function signAdminToken(): { token: string; expiresAt: number } {
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  const payload: AdminSessionPayload = {
    role: 'admin',
    jti: crypto.randomUUID(),
    iat: now,
    exp: expiresAt,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encodedPayload)
    .digest('base64url');

  return {
    token: `${encodedPayload}.${signature}`,
    expiresAt,
  };
}

function verifyAdminToken(token: string): AdminSessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encodedPayload, providedSignature] = parts;
  if (!encodedPayload || !providedSignature) return null;

  const expectedSignature = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encodedPayload)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSignature, 'utf8');
  const expectedBuf = Buffer.from(expectedSignature, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as AdminSessionPayload;

    if (
      parsed.role !== 'admin' ||
      typeof parsed.jti !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }

    const now = Date.now();
    if (parsed.exp <= now || revokedTokenIds.has(parsed.jti)) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

function requireAdminSession(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  const session = verifyAdminToken(token);
  if (!session) {
    res.status(401).json({ error: 'Invalid or expired admin session.' });
    return;
  }
  res.locals.adminSession = session;
  next();
}

export function createApiApp(options: ApiAppOptions = {}): express.Express {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '16kb' }));

  const gmailService = new GmailOAuthService(
    SESSION_SIGNING_KEY,
    options.gmailFetch
  );
  const verifyIdToken = options.verifyFirebaseIdToken ?? defaultVerifyFirebaseIdToken;

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.post('/api/admin/login', (req, res) => {
    const now = Date.now();
    pruneMaps(now);

    const clientIp = req.ip || 'unknown';
    const rateEntry = failedLoginAttempts.get(clientIp);
    if (rateEntry && rateEntry.resetAt > now && rateEntry.count >= RATE_LIMIT_MAX_ATTEMPTS) {
      res.status(429).json({
        error: 'Too many failed login attempts. Please wait a few minutes and try again.',
      });
      return;
    }

    const password = (req.body as { password?: unknown } | undefined)?.password;
    if (typeof password !== 'string' || password.length === 0 || password.length > 128) {
      res.status(400).json({ error: 'Please enter a valid password.' });
      return;
    }

    if (!verifyAdminPassword(password)) {
      const current = failedLoginAttempts.get(clientIp);
      if (current && current.resetAt > now) {
        current.count += 1;
      } else {
        failedLoginAttempts.set(clientIp, {
          count: 1,
          resetAt: now + RATE_LIMIT_WINDOW_MS,
        });
      }
      res.status(401).json({ error: 'Incorrect admin password.' });
      return;
    }

    failedLoginAttempts.delete(clientIp);
    const { token, expiresAt } = signAdminToken();
    res.status(200).json({
      authenticated: true,
      role: 'admin',
      token,
      expiresAt,
    });
  });

  app.get('/api/admin/session', requireAdminSession, (_req, res) => {
    const session = res.locals.adminSession as AdminSessionPayload;
    res.json({
      authenticated: true,
      role: session.role,
      expiresAt: session.exp,
    });
  });

  app.post('/api/admin/logout', requireAdminSession, (_req, res) => {
    const session = res.locals.adminSession as AdminSessionPayload;
    revokedTokenIds.set(session.jti, session.exp);
    res.json({ authenticated: false });
  });

  // Admin Gmail OAuth 2.0 configuration & verification endpoints (tokens stay on backend)
  app.get('/api/admin/email-settings', requireAdminSession, (_req, res) => {
    res.json(gmailService.getPublicStatus());
  });

  app.post('/api/admin/gmail/connect', requireAdminSession, async (req, res) => {
    const body = req.body as
      | {
          accessToken?: unknown;
          recipientEmail?: unknown;
          enabled?: unknown;
        }
      | undefined;

    if (!body || typeof body.accessToken !== 'string' || body.accessToken.trim().length === 0) {
      res.status(400).json({ error: 'A valid Google OAuth access token is required.' });
      return;
    }
    if (body.recipientEmail !== undefined && typeof body.recipientEmail !== 'string') {
      res.status(400).json({ error: 'Invalid recipient email format.' });
      return;
    }
    if (body.enabled !== undefined && typeof body.enabled !== 'boolean') {
      res.status(400).json({ error: 'Invalid enabled toggle value.' });
      return;
    }

    try {
      const status = await gmailService.connectWithAccessToken({
        accessToken: body.accessToken,
        recipientEmail: body.recipientEmail,
        enabled: body.enabled,
      });
      res.json(status);
    } catch (error) {
      res.status(400).json({
        error:
          error instanceof Error
            ? error.message
            : 'Unable to verify Gmail OAuth 2.0 authorization.',
        status: gmailService.getPublicStatus(),
      });
    }
  });

  const handleUpdateEmailPreferences = (req: Request, res: Response): void => {
    const body = req.body as
      | {
          recipientEmail?: unknown;
          enabled?: unknown;
        }
      | undefined;

    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid email preferences payload.' });
      return;
    }
    if (body.recipientEmail !== undefined && typeof body.recipientEmail !== 'string') {
      res.status(400).json({ error: 'Invalid recipient email format.' });
      return;
    }
    if (body.enabled !== undefined && typeof body.enabled !== 'boolean') {
      res.status(400).json({ error: 'Invalid enabled toggle value.' });
      return;
    }

    try {
      const status = gmailService.updatePreferences({
        recipientEmail: body.recipientEmail,
        enabled: body.enabled,
      });
      res.json(status);
    } catch (error) {
      res.status(400).json({
        error:
          error instanceof Error ? error.message : 'Unable to save email notification preferences.',
        status: gmailService.getPublicStatus(),
      });
    }
  };

  app.patch('/api/admin/email-settings', requireAdminSession, handleUpdateEmailPreferences);
  app.put('/api/admin/email-settings', requireAdminSession, handleUpdateEmailPreferences);

  app.post('/api/admin/email-settings/verify', requireAdminSession, async (_req, res) => {
    try {
      const report = await gmailService.verifyConnectionReport();
      res.status(200).json(report);
    } catch (error) {
      res.status(500).json({
        connected: false,
        message: 'Not Connected — Unable to verify Gmail OAuth connection.',
        errorDetail:
          error instanceof Error ? error.message : 'Gmail OAuth connection check failed.',
        status: gmailService.getPublicStatus(),
      });
    }
  });

  app.post('/api/admin/email-settings/test', requireAdminSession, async (req, res) => {
    const body = req.body as { recipientEmail?: unknown } | undefined;
    if (
      body?.recipientEmail !== undefined &&
      (typeof body.recipientEmail !== 'string' ||
        (body.recipientEmail.trim().length > 0 && !isValidEmailAddress(body.recipientEmail)))
    ) {
      res.status(400).json({ error: 'Please enter a valid recipient email address.' });
      return;
    }

    try {
      const result = await gmailService.sendTestEmail(
        typeof body?.recipientEmail === 'string' && body.recipientEmail.trim().length > 0
          ? body.recipientEmail
          : undefined
      );
      res.json({
        success: true,
        delivery: result,
        status: gmailService.getPublicStatus(),
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: error instanceof Error ? error.message : 'Failed to deliver test email.',
        status: gmailService.getPublicStatus(),
      });
    }
  });

  app.delete('/api/admin/email-settings', requireAdminSession, (_req, res) => {
    const status = gmailService.disconnect();
    res.json(status);
  });

  // Triggered after a verified user saves a new contact inquiry in Firestore
  app.post('/api/inquiries/notify', async (req, res) => {
    const now = Date.now();
    pruneMaps(now);

    const idToken = extractBearerToken(req);
    if (!idToken) {
      res.status(401).json({ error: 'Firebase authentication token required.' });
      return;
    }

    const caller = await verifyIdToken(idToken);
    if (!caller || !caller.emailVerified) {
      res.status(401).json({ error: 'Verified Firebase user token required.' });
      return;
    }

    const rateKey = `${caller.uid}:${req.ip || 'unknown'}`;
    const rateEntry = inquiryNotifyAttempts.get(rateKey);
    if (rateEntry && rateEntry.resetAt > now && rateEntry.count >= NOTIFY_RATE_LIMIT_MAX_ATTEMPTS) {
      res.status(429).json({
        error: 'Too many notification requests. Please wait a minute before sending again.',
      });
      return;
    }

    if (rateEntry && rateEntry.resetAt > now) {
      rateEntry.count += 1;
    } else {
      inquiryNotifyAttempts.set(rateKey, {
        count: 1,
        resetAt: now + NOTIFY_RATE_LIMIT_WINDOW_MS,
      });
    }

    const body = req.body as
      | {
          inquiryId?: unknown;
          name?: unknown;
          email?: unknown;
          subject?: unknown;
          message?: unknown;
        }
      | undefined;

    if (
      !body ||
      typeof body.inquiryId !== 'string' ||
      !INQUIRY_ID_PATTERN.test(body.inquiryId) ||
      typeof body.name !== 'string' ||
      typeof body.email !== 'string' ||
      typeof body.subject !== 'string' ||
      typeof body.message !== 'string'
    ) {
      res.status(400).json({ error: 'Invalid inquiry payload.' });
      return;
    }

    const name = body.name.trim();
    const email = body.email.trim();
    const subject = body.subject.trim();
    const message = body.message.trim();

    if (
      name.length < 2 ||
      name.length > 100 ||
      !isValidEmailAddress(email) ||
      subject.length < 3 ||
      subject.length > 150 ||
      message.length < 15 ||
      message.length > 1000
    ) {
      res.status(400).json({ error: 'Inquiry fields do not match required validation bounds.' });
      return;
    }

    try {
      const outcome = await gmailService.sendInquiryNotification({
        inquiryId: body.inquiryId,
        name,
        email,
        subject,
        message,
        senderUid: caller.uid,
      });

      res.json(outcome);
    } catch (error) {
      res.status(502).json({
        delivered: false,
        error:
          error instanceof Error
            ? error.message
            : 'Unable to send Gmail notification for this inquiry.',
      });
    }
  });

  return app;
}

async function startServer(): Promise<void> {
  const app = createApiApp();
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

const isMainModule =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  void startServer();
}
