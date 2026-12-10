import assert from 'node:assert/strict';
import test from 'node:test';
import { isPlatformOwnerEmail } from '../server/middleware/auth.ts';
import { assertSafePublicUrl } from '../server/services/jobDiscovery.ts';
import {
  executeWithModelFallback,
  getTelemetrySummary,
  selectCandidateModels,
} from '../server/services/modelManager.ts';
import {
  analyzeDuplicateOrRepost,
  canonicalizeJobUrl,
} from '../server/services/proactiveDiscovery.ts';
import { validateResumeBufferContent } from '../server/services/resumeParser.ts';
import type { JobRecord } from '../src/types/applyain.ts';

test('modelManager retries transient 503 and automatically falls back to compatible model', async () => {
  const attemptedModels: string[] = [];
  const res = await executeWithModelFallback<string>({
    taskType: 'resume_extraction',
    requiredCapabilities: ['pdf'],
    runWithModel: async (modelId) => {
      attemptedModels.push(modelId);
      if (modelId === 'gemini-4-hydrogen') {
        const err = new Error('503 UNAVAILABLE high demand') as Error & { status?: number };
        err.status = 503;
        throw err;
      }
      return {
        result: 'ok-from-fallback',
        promptTokens: 500,
        outputTokens: 150,
      };
    },
  });

  assert.equal(res.result, 'ok-from-fallback');
  assert.equal(res.fallbackUsed, true);
  assert.equal(res.modelUsed, 'gemini-3.5-flash-lite');
  assert.ok(attemptedModels.includes('gemini-4-hydrogen'));
  assert.ok(attemptedModels.includes('gemini-3.5-flash-lite'));

  const telemetry = getTelemetrySummary();
  assert.ok(telemetry.totalRequests >= 2);
  assert.ok(telemetry.fallbackCount >= 1);
  assert.ok(telemetry.estimatedCostUsd > 0);
});

test('modelManager selects routine flash-lite first for email classification', () => {
  const candidates = selectCandidateModels('email_classification', ['structuredJson']);
  assert.equal(candidates[0], 'gemini-3.5-flash-lite');
});

test('modelManager suppresses raw API error messages when all models fail', async () => {
  await assert.rejects(
    async () => {
      await executeWithModelFallback({
        taskType: 'job_parsing',
        runWithModel: async () => {
          const err = new Error('HTTP 429 Quota exceeded for secret_key_xyz') as Error & {
            status?: number;
          };
          err.status = 429;
          throw err;
        },
      });
    },
    (err: Error) => {
      assert.ok(!err.message.includes('secret_key_xyz'));
      assert.ok(err.message.toLowerCase().includes('demand is temporarily high'));
      return true;
    },
  );
});

test('validateResumeBufferContent enforces PDF/DOCX magic bytes and rejects spoofing', () => {
  const validPdf = Buffer.from('%PDF-1.7\n' + 'a'.repeat(120), 'ascii');
  assert.doesNotThrow(() => validateResumeBufferContent(validPdf, 'application/pdf'));

  const fakePdf = Buffer.from('NOT A PDF JUST TEXT ' + 'a'.repeat(120), 'utf-8');
  assert.throws(
    () => validateResumeBufferContent(fakePdf, 'application/pdf'),
    /valid PDF document/,
  );

  const validDocx = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(120, 1)]);
  assert.doesNotThrow(() =>
    validateResumeBufferContent(
      validDocx,
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ),
  );

  const fakeDocx = Buffer.from('<html>not a docx archive</html>' + 'x'.repeat(80), 'utf-8');
  assert.throws(
    () =>
      validateResumeBufferContent(
        fakeDocx,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ),
    /valid DOCX document/,
  );
});

test('canonicalizeJobUrl strips tracking params and analyzeDuplicateOrRepost detects duplicates and reposts', () => {
  const cleanUrl = canonicalizeJobUrl(
    'https://boards.greenhouse.io/acme/jobs/12345/?utm_source=linkedin&gh_src=abc',
  );
  assert.equal(cleanUrl, 'https://boards.greenhouse.io/acme/jobs/12345');

  const existing: JobRecord[] = [
    {
      id: 'job_existing_1',
      ownerId: 'u1',
      employer: 'Acme Systems',
      title: 'Principal Data Architect',
      location: 'Remote, US',
      workArrangement: 'Remote',
      salaryDisclosed: false,
      description:
        'Lead enterprise data architecture, governance, cloud streaming pipelines, BigQuery warehouse design, and stakeholder mentorship across finance and engineering.',
      requiredQualifications: ['10+ years data architecture'],
      preferredQualifications: [],
      educationRequirements: 'Not specified',
      educationCategory: 'unspecified',
      applicationUrl: 'https://boards.greenhouse.io/acme/jobs/12345',
      originalSource: 'Greenhouse',
      requisitionId: 'REQ-100',
      dateDiscovered: '2026-10-01T00:00:00Z',
      dateLastVerified: '2026-10-01T00:00:00Z',
      isDuplicate: false,
      isExpired: false,
      status: 'Applied',
    },
  ];

  // Exact canonical URL duplicate
  const dupByUrl = analyzeDuplicateOrRepost(
    {
      employer: 'Acme Systems',
      title: 'Principal Data Architect',
      location: 'Remote',
      applicationUrl: 'https://boards.greenhouse.io/acme/jobs/12345?utm_source=indeed',
      description: 'Short snippet',
    },
    existing,
  );
  assert.equal(dupByUrl.kind, 'duplicate');
  assert.equal(dupByUrl.matchedJob?.id, 'job_existing_1');

  // Repost detection when candidate already Applied and new requisitionId appears
  const repost = analyzeDuplicateOrRepost(
    {
      employer: 'Acme Systems',
      title: 'Principal Data Architect',
      location: 'Remote, US',
      applicationUrl: 'https://boards.greenhouse.io/acme/jobs/99999',
      requisitionId: 'REQ-205',
      description: 'New requisition posting',
    },
    existing,
  );
  assert.equal(repost.kind, 'repost');
  assert.equal(repost.matchedJob?.id, 'job_existing_1');
});

test('assertSafePublicUrl blocks SSRF private and localhost targets', async () => {
  await assert.rejects(() => assertSafePublicUrl('http://127.0.0.1:8080/admin'));
  await assert.rejects(() => assertSafePublicUrl('http://localhost:3000/api/health'));
  await assert.rejects(() => assertSafePublicUrl('http://169.254.169.254/latest/meta-data/'));
});

test('isPlatformOwnerEmail allows verified owner and blocks standard users', () => {
  assert.equal(isPlatformOwnerEmail('jumi@teamain.org'), true);
  assert.equal(isPlatformOwnerEmail('JUMI@TEAMAIN.ORG'), true);
  assert.equal(isPlatformOwnerEmail('candidate@example.com'), false);
  assert.equal(isPlatformOwnerEmail(''), false);
});
