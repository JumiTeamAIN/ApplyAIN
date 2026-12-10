/**
 * Dirty Dozen Security Rule Verification Matrix for ApplyAIN
 * Maps each adversarial payload from security_spec.md to expected PERMISSION_DENIED.
 */

export interface DirtyDozenCase {
  id: string;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expectedOutcome: 'PERMISSION_DENIED';
  reason: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    name: 'Cross-User Profile Read',
    path: '/users/userA/profile/candidate',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
    reason: 'request.auth.uid !== userA',
  },
  {
    id: 'DD-02',
    name: 'Cross-User Job List Query',
    path: '/users/userA/jobs',
    operation: 'list',
    expectedOutcome: 'PERMISSION_DENIED',
    reason: 'isOwner(userA) fails for userB',
  },
  {
    id: 'DD-03',
    name: 'Identity Spoofing on Create',
    path: '/users/userA/jobs/job_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    reason: 'incoming().ownerId !== userA',
  },
  {
    id: 'DD-04',
    name: 'Ghost Field / Shadow Update',
    path: '/users/userA',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    reason: 'isAdmin ghost key rejected by keys().hasOnly()',
  },
  {
    id: 'DD-05',
    name: 'Unverified Email Write',
    path: '/users/userA/jobs/job_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    reason: 'request.auth.token.email_verified !== true',
  },
  {
    id: 'DD-06',
    name: 'Invalid Path ID Poisoning',
    path: '/users/userA/jobs/invalid..path..id',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    reason: 'isValidId() rejects non-alphanumeric path segments',
  },
  {
    id: 'DD-07',
    name: 'Timestamp Forgery',
    path: '/users/userA/jobs/job_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    reason: 'incoming().createdAt !== request.time',
  },
  {
    id: 'DD-08',
    name: 'Immutable Owner Mutation',
    path: '/users/userA/jobs/job_1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    reason: 'ownerId excluded from affectedKeys().hasOnly() and checked immutable',
  },
  {
    id: 'DD-09',
    name: 'Invalid Status Injection',
    path: '/users/userA/jobs/job_1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    reason: 'isValidJobStatus() enforces 14 canonical statuses',
  },
  {
    id: 'DD-10',
    name: 'Oversized Description Payload',
    path: '/users/userA/jobs/job_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    reason: 'description.size() > 25000 rejected',
  },
  {
    id: 'DD-11',
    name: 'Unbounded Array Exhaustion',
    path: '/users/userA/profile/candidate',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    reason: 'technicalSkills.size() > 80 rejected',
  },
  {
    id: 'DD-12',
    name: 'Audit Log Tampering',
    path: '/users/userA/auditLogs/log_1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    reason: 'allow update: if false on auditLogs',
  },
];
