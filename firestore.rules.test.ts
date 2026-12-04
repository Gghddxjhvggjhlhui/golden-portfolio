import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createApiApp } from './server.ts';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');

test('Dirty Dozen security invariants are enforced in firestore.rules and blueprint', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));

  // 1. Default deny safety net
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);

  // 2. Verified email requirement on writes
  assert.match(rules, /request\.auth\.token\.email_verified == true/);

  // 3. PII isolation on private user profile
  assert.match(rules, /match \/users\/\{userId\}\/private\/profile/);
  assert.match(rules, /isOwner\(userId\)/);

  // 4. Identity integrity & ID regex guard
  assert.match(rules, /isValidId\(id\)/);
  assert.match(rules, /incoming\(\)\.senderUid == request\.auth\.uid/);

  // 5. Strict key allowlisting (no shadow fields)
  assert.match(rules, /data\.keys\(\)\.hasAll\(/);
  assert.match(rules, /data\.keys\(\)\.hasOnly\(/);

  // 6. State shortcutting & sender terminal locking
  assert.match(rules, /incoming\(\)\.status == 'submitted'/);
  assert.match(rules, /existing\(\)\.status == 'submitted'/);

  // 7. Temporal integrity using request.time
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);

  // 8. Volumetric string bounds synced with blueprint
  const inquiryProps = blueprint.entities.ContactInquiry.properties;
  assert.equal(inquiryProps.name.maxLength, 100);
  assert.equal(inquiryProps.email.maxLength, 254);
  assert.equal(inquiryProps.subject.maxLength, 150);
  assert.equal(inquiryProps.message.maxLength, 1000);
  assert.match(rules, /data\.message\.size\(\) >= 15 &&\s+data\.message\.size\(\) <= 1000/);

  // 9. Query list enforcement without client delegation
  assert.match(rules, /allow list: if isSignedIn\(\) &&\s+\(existing\(\)\.senderUid == request\.auth\.uid \|\| isPortfolioOwner\(\)\);/);

  // 10. Validation helper wraps update block and admin edit allowlist excludes senderUid/createdAt
  assert.match(rules, /allow update: if isVerifiedUser\(\) &&\s+isValidId\(inquiryId\) &&\s+isValidInquiry\(incoming\(\)\)/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(\['name', 'email', 'subject', 'message', 'status', 'updatedAt'\]\)/);
});

test('Backend admin authentication validates password securely and protects session routes', async () => {
  const app = createApiApp();
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Failed to bind test server');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;

    // Unauthenticated session check must fail with 401
    const unauthRes = await fetch(`${baseUrl}/api/admin/session`);
    assert.equal(unauthRes.status, 401);

    // Wrong password must fail with 401
    const badLoginRes = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'wrong-password' }),
    });
    assert.equal(badLoginRes.status, 401);

    // Empty or invalid payload must fail with 400
    const emptyLoginRes = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: '' }),
    });
    assert.equal(emptyLoginRes.status, 400);

    // Valid classroom demo password succeeds and returns signed bearer token
    const goodLoginRes = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: '1234' }),
    });
    assert.equal(goodLoginRes.status, 200);
    const loginBody = (await goodLoginRes.json()) as {
      authenticated: boolean;
      role: string;
      token: string;
    };
    assert.equal(loginBody.authenticated, true);
    assert.equal(loginBody.role, 'admin');
    assert.ok(loginBody.token.includes('.'));

    // Valid bearer token passes session verification
    const sessionRes = await fetch(`${baseUrl}/api/admin/session`, {
      headers: { Authorization: `Bearer ${loginBody.token}` },
    });
    assert.equal(sessionRes.status, 200);
    const sessionBody = (await sessionRes.json()) as { authenticated: boolean; role: string };
    assert.equal(sessionBody.authenticated, true);
    assert.equal(sessionBody.role, 'admin');

    // Logout revokes token so subsequent session checks return 401
    const logoutRes = await fetch(`${baseUrl}/api/admin/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${loginBody.token}` },
    });
    assert.equal(logoutRes.status, 200);

    const postLogoutRes = await fetch(`${baseUrl}/api/admin/session`, {
      headers: { Authorization: `Bearer ${loginBody.token}` },
    });
    assert.equal(postLogoutRes.status, 401);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Admin Review button fetches Firestore inquiry and displays all required detail fields', () => {
  const adminSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/AdminSection.tsx'),
    'utf8'
  );

  // Review button exists and triggers handleOpenReview
  assert.match(adminSource, /onClick=\{\(\) => void handleOpenReview\(record\)\}/);
  assert.match(adminSource, /<span>Review<\/span>/);

  // handleOpenReview reads fresh document from Firestore inquiries collection
  assert.match(adminSource, /getDoc\(doc\(db,\s*'inquiries',\s*record\.id\)\)/);

  // Review dialog displays Name, Email, Status, Date, Subject, and Message
  assert.match(adminSource, /role="dialog"/);
  assert.match(adminSource, />Name<\/span>/);
  assert.match(adminSource, />Email<\/span>/);
  assert.match(adminSource, />Status<\/span>/);
  assert.match(adminSource, />Date<\/span>/);
  assert.match(adminSource, />Subject<\/span>/);
  assert.match(adminSource, />Message<\/span>/);
  assert.match(adminSource, /viewingInquiry\.name/);
  assert.match(adminSource, /viewingInquiry\.email/);
  assert.match(adminSource, /viewingInquiry\.subject/);
  assert.match(adminSource, /viewingInquiry\.message/);
  assert.match(adminSource, /formatDateTime\(viewingInquiry\.createdAt\)/);
});

test('Backend Gmail OAuth 2.0 flow, token isolation, Check Connection, Send Test Email, and inquiry alerts work securely', async () => {
  const sentGmailRequests: Array<{
    authorization: string;
    rawMimeDecoded: string;
  }> = [];
  let forceNextGmailForbidden = false;

  const mockFetch: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();

    if (url === 'https://oauth2.googleapis.com/tokeninfo') {
      const params = new URLSearchParams(String(init?.body || ''));
      const token = params.get('access_token');

      if (token === 'oauth-token-without-gmail-scope') {
        return new Response(
          JSON.stringify({
            email: 'goldengupta841434@gmail.com',
            email_verified: 'true',
            scope: 'openid email profile',
            expires_in: '3599',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (token === 'valid-oauth-gmail-token-secret-123') {
        return new Response(
          JSON.stringify({
            email: 'goldengupta841434@gmail.com',
            email_verified: 'true',
            scope: 'openid email profile https://www.googleapis.com/auth/gmail.send',
            expires_in: '3599',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({ error: 'invalid_token', error_description: 'Invalid Value' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url === 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send') {
      const headers = new Headers(init?.headers);
      const authHeader = headers.get('Authorization') || '';
      if (authHeader !== 'Bearer valid-oauth-gmail-token-secret-123') {
        return new Response(
          JSON.stringify({ error: { code: 401, message: 'Invalid Credentials' } }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (forceNextGmailForbidden) {
        forceNextGmailForbidden = false;
        return new Response(
          JSON.stringify({
            error: { code: 403, message: 'Gmail API has not been used in project before or it is disabled.' },
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        );
      }
      const parsedBody = JSON.parse(String(init?.body || '{}')) as { raw?: string };
      const rawMimeDecoded = parsedBody.raw
        ? Buffer.from(parsedBody.raw, 'base64url').toString('utf8')
        : '';
      sentGmailRequests.push({ authorization: authHeader, rawMimeDecoded });
      return new Response(
        JSON.stringify({
          id: `gmail-msg-${sentGmailRequests.length}`,
          threadId: `thread-${sentGmailRequests.length}`,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    throw new Error(`Unexpected external fetch URL in test: ${url}`);
  };

  const app = createApiApp({
    gmailFetch: mockFetch,
    verifyFirebaseIdToken: async (token) => {
      if (token === 'valid-firebase-id-token') {
        return {
          uid: 'visitorUid123',
          email: 'visitor@example.com',
          emailVerified: true,
        };
      }
      if (token === 'unverified-firebase-token') {
        return {
          uid: 'unverifiedUid',
          email: 'unverified@example.com',
          emailVerified: false,
        };
      }
      return null;
    },
  });

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Failed to bind test server');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;

    // 1. All admin Gmail OAuth endpoints reject unauthenticated requests
    assert.equal((await fetch(`${baseUrl}/api/admin/email-settings`)).status, 401);
    assert.equal(
      (
        await fetch(`${baseUrl}/api/admin/gmail/connect`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accessToken: 'valid-oauth-gmail-token-secret-123' }),
        })
      ).status,
      401
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/admin/email-settings/test`, { method: 'POST' })).status,
      401
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/inquiries/notify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        })
      ).status,
      401
    );

    // 2. Log in as admin
    const loginRes = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: '1234' }),
    });
    assert.equal(loginRes.status, 200);
    const { token: adminToken } = (await loginRes.json()) as { token: string };

    // 3. Initial status is not_configured with no test delivery recorded
    const initialRes = await fetch(`${baseUrl}/api/admin/email-settings`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(initialRes.status, 200);
    const initialStatus = (await initialRes.json()) as {
      configured: boolean;
      connectionStatus: string;
      hasAccessToken: boolean;
      lastTestSentAt: string | null;
      lastTestMessageId: string | null;
    };
    assert.equal(initialStatus.configured, false);
    assert.equal(initialStatus.connectionStatus, 'not_configured');
    assert.equal(initialStatus.hasAccessToken, false);
    assert.equal(initialStatus.lastTestSentAt, null);
    assert.equal(initialStatus.lastTestMessageId, null);

    // 3b. Check Connection before connecting clearly reports Not Connected
    const unconfiguredVerifyRes = await fetch(`${baseUrl}/api/admin/email-settings/verify`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(unconfiguredVerifyRes.status, 200);
    const unconfiguredReport = (await unconfiguredVerifyRes.json()) as {
      connected: boolean;
      message: string;
      status: { connectionStatus: string };
    };
    assert.equal(unconfiguredReport.connected, false);
    assert.match(unconfiguredReport.message, /^Not Connected/);
    assert.equal(unconfiguredReport.status.connectionStatus, 'not_configured');

    // 3c. Send Test Email before connecting fails cleanly with clear error
    const unconfiguredTestRes = await fetch(`${baseUrl}/api/admin/email-settings/test`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(unconfiguredTestRes.status, 400);
    const unconfiguredTestBody = (await unconfiguredTestRes.json()) as {
      success: boolean;
      error: string;
      status: { lastTestMessageId: string | null };
    };
    assert.equal(unconfiguredTestBody.success, false);
    assert.match(unconfiguredTestBody.error, /not connected/i);
    assert.equal(unconfiguredTestBody.status.lastTestMessageId, null);

    // 4. OAuth token missing gmail.send scope is rejected without leaking token
    const missingScopeRes = await fetch(`${baseUrl}/api/admin/gmail/connect`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        accessToken: 'oauth-token-without-gmail-scope',
      }),
    });
    assert.equal(missingScopeRes.status, 400);
    const missingScopeText = await missingScopeRes.text();
    assert.equal(missingScopeText.includes('oauth-token-without-gmail-scope'), false);

    // 5. Valid OAuth token connects, stores sealed token on backend, and leaves test status untested
    const connectRes = await fetch(`${baseUrl}/api/admin/gmail/connect`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        accessToken: 'valid-oauth-gmail-token-secret-123',
        recipientEmail: 'goldengupta841434@gmail.com',
        enabled: true,
      }),
    });
    assert.equal(connectRes.status, 200);
    const connectText = await connectRes.text();
    assert.equal(connectText.includes('valid-oauth-gmail-token-secret-123'), false);
    const connectedStatus = JSON.parse(connectText) as {
      configured: boolean;
      connectionStatus: string;
      connectedEmail: string;
      recipientEmail: string;
      hasAccessToken: boolean;
      lastTestSentAt: string | null;
      lastTestMessageId: string | null;
    };
    assert.equal(connectedStatus.configured, true);
    assert.equal(connectedStatus.connectionStatus, 'connected');
    assert.equal(connectedStatus.connectedEmail, 'goldengupta841434@gmail.com');
    assert.equal(connectedStatus.recipientEmail, 'goldengupta841434@gmail.com');
    assert.equal(connectedStatus.hasAccessToken, true);
    assert.equal(connectedStatus.lastTestSentAt, null);
    assert.equal(connectedStatus.lastTestMessageId, null);

    // 6. Check Connection verifies active OAuth token live and returns ConnectionCheckReport
    const verifyRes = await fetch(`${baseUrl}/api/admin/email-settings/verify`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(verifyRes.status, 200);
    const verifiedReport = (await verifyRes.json()) as {
      connected: boolean;
      message: string;
      status: { connectionStatus: string; lastTestMessageId: string | null };
    };
    assert.equal(verifiedReport.connected, true);
    assert.match(verifiedReport.message, /^Connected/);
    assert.equal(verifiedReport.status.connectionStatus, 'connected');
    assert.equal(verifiedReport.status.lastTestMessageId, null);

    // 7. Send Test Email delivers through Gmail REST API with Bearer OAuth token and records messageId
    const testEmailRes = await fetch(`${baseUrl}/api/admin/email-settings/test`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(testEmailRes.status, 200);
    const testEmailBody = (await testEmailRes.json()) as {
      success: boolean;
      delivery: { recipientEmail: string; messageId: string };
      status: { lastTestMessageId: string | null };
    };
    assert.equal(testEmailBody.success, true);
    assert.equal(testEmailBody.delivery.recipientEmail, 'goldengupta841434@gmail.com');
    assert.equal(testEmailBody.delivery.messageId, 'gmail-msg-1');
    assert.equal(testEmailBody.status.lastTestMessageId, 'gmail-msg-1');
    assert.equal(sentGmailRequests.length, 1);

    // 7b. Gmail API 403 error surfaces detailed error and flips status to error
    forceNextGmailForbidden = true;
    const forbiddenTestRes = await fetch(`${baseUrl}/api/admin/email-settings/test`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(forbiddenTestRes.status, 400);
    const forbiddenTestBody = (await forbiddenTestRes.json()) as {
      success: boolean;
      error: string;
      status: { connectionStatus: string; lastError: string | null };
    };
    assert.equal(forbiddenTestBody.success, false);
    assert.match(forbiddenTestBody.error, /HTTP 403/);
    assert.equal(forbiddenTestBody.status.connectionStatus, 'error');
    assert.match(forbiddenTestBody.status.lastError || '', /HTTP 403/);

    // 8. Unverified Firebase caller cannot trigger inquiry notification
    const unverifiedNotifyRes = await fetch(`${baseUrl}/api/inquiries/notify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer unverified-firebase-token',
      },
      body: JSON.stringify({
        inquiryId: 'inq_123',
        name: 'Alice',
        email: 'alice@example.com',
        subject: 'Podcast Guest Invite',
        message: 'Would love to collaborate on a media podcast episode.',
      }),
    });
    assert.equal(unverifiedNotifyRes.status, 401);

    // 9. Verified Firebase caller triggers inquiry notification via Gmail API
    const notifyRes = await fetch(`${baseUrl}/api/inquiries/notify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-firebase-id-token',
      },
      body: JSON.stringify({
        inquiryId: 'inq_456',
        name: 'Aarav <Media>',
        email: 'aarav@example.com',
        subject: 'Anchoring & Documentary Project',
        message: 'Hello Golden, we are producing a documentary reel and would love to connect.',
      }),
    });
    assert.equal(notifyRes.status, 200);
    const notifyBody = (await notifyRes.json()) as { delivered: boolean };
    assert.equal(notifyBody.delivered, true);
    assert.equal(sentGmailRequests.length, 2);
    assert.match(sentGmailRequests[1].rawMimeDecoded, /To: goldengupta841434@gmail\.com/);
    assert.match(sentGmailRequests[1].rawMimeDecoded, /Reply-To: aarav@example\.com/);

    // 10. Disconnecting clears backend OAuth token
    const clearRes = await fetch(`${baseUrl}/api/admin/email-settings`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(clearRes.status, 200);
    const clearedStatus = (await clearRes.json()) as {
      configured: boolean;
      hasAccessToken: boolean;
      lastTestMessageId: string | null;
    };
    assert.equal(clearedStatus.configured, false);
    assert.equal(clearedStatus.hasAccessToken, false);
    assert.equal(clearedStatus.lastTestMessageId, null);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

