# ApplyAIN Security Specification & Payload-First Verification

## 1. Core Data Invariants
1. Strict User-Level Isolation: Every document under `/users/{userId}` and its subcollections (`profile`, `preferences`, `jobs`, `activity`, `emails`, `auditLogs`) is readable, writable, and deletable ONLY by the verified authenticated owner (`request.auth.uid == userId && request.auth.token.email_verified == true`).
2. Identity Integrity: Every created/updated document must enforce `incoming().uid == userId` (for `UserAccount`) or `incoming().ownerId == userId` (for all owned subcollections), and `ownerId`/`uid` and `createdAt` are immutable once written.
3. Path Variable Hardening: All document ID path variables (`userId`, `profileId`, `prefId`, `jobId`, `activityId`, `emailId`, `logId`) must pass `isValidId(id)` (`^[a-zA-Z0-9_-]+$`, `size <= 128`).
4. Temporal Integrity: Every `create` enforces `incoming().createdAt == request.time && incoming().updatedAt == request.time` (or `createdAt == request.time` for immutable logs). Every `update` enforces `incoming().updatedAt == request.time` and `incoming().createdAt == existing().createdAt`.
5. Anti-Update-Gap & Strict Keys: Every `create` enforces exact `keys().hasAll(...) && keys().hasOnly(...)`, and every `update` uses action-gated `affectedKeys().hasOnly(...)` combined with full `isValid[Entity](incoming())` checks.
6. Bounded Lists & String Limits: Every string enforces `.size() <= MAX` and every array enforces `.size() <= MAX` to block payload exhaustion.
7. Immutable Audit Logs: `auditLogs` are append-only (`create` and `read` only; `delete` allowed ONLY during user account deletion or explicit user retention purge, no `update`).

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)
1. Cross-User Profile Read: User B attempts `get(/users/userA/profile/candidate)` -> DENIED.
2. Cross-User Job List Query: User B attempts `list(/users/userA/jobs)` -> DENIED.
3. Identity Spoofing on Create: User A attempts `create(/users/userA/jobs/job1)` with `ownerId: "userB"` -> DENIED.
4. Ghost Field / Shadow Update: User A attempts `create(/users/userA)` with extra `"isAdmin": true` -> DENIED (`hasOnly` rejection).
5. Unverified Email Write: User A with `email_verified: false` attempts to write `/users/userA/jobs/job1` -> DENIED.
6. Invalid Path ID Poisoning: User A attempts `create(/users/userA/jobs/invalid..path..id)` -> DENIED (`isValidId`).
7. Timestamp Forgery: User A attempts `create(/users/userA/jobs/job1)` with backdated `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> DENIED.
8. Immutable Owner Mutation: User A attempts `update(/users/userA/jobs/job1)` changing `ownerId` -> DENIED.
9. Invalid Status Injection: User A attempts `update(/users/userA/jobs/job1)` setting `status: "HiredAutomatically"` -> DENIED (enum check).
10. Oversized Description Payload: User A attempts `create(/users/userA/jobs/job1)` with 100KB `description` string -> DENIED (`size() <= 25000`).
11. Unbounded Array Exhaustion: User A attempts `update(/users/userA/profile/candidate)` with 200 items in `technicalSkills` -> DENIED (`size() <= 80`).
12. Audit Log Tampering: User A attempts `update(/users/userA/auditLogs/log1)` to alter an audit entry -> DENIED (`allow update: if false`).
