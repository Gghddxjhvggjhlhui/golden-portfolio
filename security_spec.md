# Security Specification & Red-Team Audit

## 1. Data Invariants

1. **PII Isolation (`users/{userId}/private/profile`)**:
   - Only the authenticated, email-verified user whose `request.auth.uid == userId` may read (`get`), create, or update their own private profile document.
   - Collection-wide `list` queries on `users` or `private` are denied.
   - `uid` and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
2. **Inquiry Ownership & Integrity (`inquiries/{inquiryId}`)**:
   - Every inquiry must belong to `senderUid == request.auth.uid` on creation, with `email_verified == true`.
   - Initial `status` must be `'submitted'`; users cannot forge `'reviewed'` on creation.
   - `list` queries are strictly constrained to `resource.data.senderUid == request.auth.uid` (or the verified portfolio owner `goldengupta841434@gmail.com`).
   - Once an inquiry transitions to terminal status `'reviewed'`, no further updates are permitted.
   - Document IDs must satisfy `^[a-zA-Z0-9_\\-]+$` with length `1..128`.
   - All string fields have strict `min` and `max` bounds synchronized with `firebase-blueprint.json`.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Target | Adversarial Payload / Action | Expected Result |
|---|---------------|------------------------------|-----------------|
| 1 | Unauthenticated Read | `get` or `list` on `/inquiries/{id}` with `auth == null` | `PERMISSION_DENIED` |
| 2 | Unverified Email Write | `create` on `/inquiries/inq1` with `auth.token.email_verified == false` | `PERMISSION_DENIED` |
| 3 | Cross-User Profile Read | `get` on `/users/otherUid/private/profile` as `userA` | `PERMISSION_DENIED` |
| 4 | Identity Spoofing | `create` on `/inquiries/inq2` with `senderUid: "victimUid"` while signed in as `attackerUid` | `PERMISSION_DENIED` |
| 5 | Ghost / Shadow Field | `create` on `/inquiries/inq3` adding `isAdmin: true` or `priority: "high"` | `PERMISSION_DENIED` |
| 6 | State Shortcutting | `create` on `/inquiries/inq4` with `status: "reviewed"` | `PERMISSION_DENIED` |
| 7 | Client Timestamp Spoof | `create` on `/inquiries/inq5` with `createdAt: Timestamp(2020-01-01)` instead of `request.time` | `PERMISSION_DENIED` |
| 8 | ID Poisoning | `create` on `/inquiries/${"a".repeat(200)}` or `/inquiries/bad$id` | `PERMISSION_DENIED` |
| 9 | Denial of Wallet String | `create` on `/inquiries/inq6` with `message: "x".repeat(5000)` (> 1000 limit) | `PERMISSION_DENIED` |
| 10 | Email Spoof Owner Check | `list` all `/inquiries` with `email: "goldengupta841434@gmail.com"` and `email_verified: false` | `PERMISSION_DENIED` |
| 11 | Immutable Field Tamper | `update` on `/inquiries/inq1` modifying `senderUid` or `createdAt` | `PERMISSION_DENIED` |
| 12 | Terminal State Bypass | `update` on `/inquiries/inq1` when existing `status == "reviewed"` | `PERMISSION_DENIED` |
