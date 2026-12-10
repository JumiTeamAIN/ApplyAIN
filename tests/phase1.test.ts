import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { computePipelineAnalytics } from '../src/lib/analytics.ts';
import {
  discoverSupportedModels,
  getModelConfig,
  testModelAvailability,
  updateModelConfig,
} from '../server/services/modelManager.ts';
import {
  getFirebaseBackendConfig,
  isPlatformOwnerEmail,
} from '../server/middleware/auth.ts';
import type { JobRecord, RecruitmentEmail } from '../src/types/applyain.ts';

test('firebase-applet-config.json preserves projectId and named firestoreDatabaseId', () => {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as {
    projectId?: string;
    firestoreDatabaseId?: string;
    oAuthClientId?: string;
  };
  assert.equal(raw.projectId, 'gen-lang-client-0488200827');
  assert.equal(raw.firestoreDatabaseId, 'ai-studio-ab5238c2-e4d5-4a21-bc8f-4b9350a64c9e');
  assert.ok(raw.oAuthClientId && raw.oAuthClientId.includes('.apps.googleusercontent.com'));

  const backendCfg = getFirebaseBackendConfig();
  assert.equal(backendCfg.projectId, 'gen-lang-client-0488200827');
  assert.equal(backendCfg.firestoreDatabaseId, 'ai-studio-ab5238c2-e4d5-4a21-bc8f-4b9350a64c9e');
  assert.equal(backendCfg.configHasExplicitDatabaseId, true);
});

test('computePipelineAnalytics computes Search Profile stats, response rate, and top skills honestly', () => {
  const jobs: JobRecord[] = [
    {
      id: 'j1',
      ownerId: 'u1',
      employer: 'Northstar Analytics',
      title: 'Staff Data Engineer',
      location: 'Remote',
      workArrangement: 'Remote',
      salaryDisclosed: true,
      salaryMin: 165000,
      salaryMax: 195000,
      salaryCurrency: 'USD',
      description: 'Build warehouse pipelines.',
      requiredQualifications: ['TypeScript', 'BigQuery', 'SQL'],
      preferredQualifications: [],
      educationRequirements: 'Not specified',
      educationCategory: 'unspecified',
      applicationUrl: 'https://example.com/jobs/1',
      originalSource: 'Gemini Search Grounding',
      dateDiscovered: '2026-12-01T00:00:00Z',
      dateLastVerified: '2026-12-01T00:00:00Z',
      isDuplicate: false,
      isExpired: false,
      status: 'Interview requested',
      searchProfileId: 'sp_data',
      searchProfileName: 'Data Leadership',
      appliedAt: '2026-12-02T00:00:00Z',
      qualificationAnalysis: {
        score: 88,
        eligible: true,
        reasons: ['Strong fit'],
        matchingSkills: ['TypeScript', 'BigQuery'],
        transferableExperience: [],
        missingQualifications: [],
        mandatoryConflicts: [],
        educationAnalysis: {
          category: 'unspecified',
          requirementSummary: 'None',
          candidateMeets: true,
          rationale: 'Unspecified',
        },
        recommendedResumeVersion: 'Primary Verified Resume',
        alternativeCareers: [],
        manualOverrideScore: null,
        manualOverrideNote: '',
        analyzedAt: '2026-12-01T00:00:00Z',
      },
    },
    {
      id: 'j2',
      ownerId: 'u1',
      employer: 'Apex Bio',
      title: 'Engineering Manager',
      location: 'Seattle, WA',
      workArrangement: 'Hybrid',
      salaryDisclosed: false,
      description: 'Lead platform engineering team.',
      requiredQualifications: ['TypeScript', 'Kubernetes'],
      preferredQualifications: [],
      educationRequirements: 'Not specified',
      educationCategory: 'unspecified',
      applicationUrl: 'https://example.com/jobs/2',
      originalSource: 'Greenhouse',
      dateDiscovered: '2026-12-03T00:00:00Z',
      dateLastVerified: '2026-12-03T00:00:00Z',
      isDuplicate: false,
      isExpired: false,
      status: 'Applied',
      searchProfileId: 'sp_mgr',
      searchProfileName: 'Engineering Management',
      appliedAt: '2026-12-04T00:00:00Z',
    },
  ];

  const emails: RecruitmentEmail[] = [
    {
      id: 'e1',
      ownerId: 'u1',
      subject: 'Interview invitation for Staff Data Engineer',
      senderEmail: 'recruiting@northstar.example',
      receivedAt: '2026-12-05T00:00:00Z',
      bodyExcerpt: 'We would like to schedule an interview.',
      classification: 'interview_invitation',
      confidence: 0.94,
      matchedJobId: 'j1',
      matchConfidence: 0.96,
      statusAction: 'approved',
    },
  ];

  const result = computePipelineAnalytics(jobs, emails);
  assert.equal(result.appliedCount, 2);
  assert.equal(result.interviewCount, 1);
  assert.equal(result.employerResponseRate, 50);
  assert.equal(result.interviewConversionRate, 50);
  assert.equal(result.avgResponseDays, 3);
  assert.equal(result.bySearchProfile.length, 2);
  assert.equal(result.frequentlyRequestedSkills[0].skill, 'TypeScript');
  assert.equal(result.sampleSufficiency.isSufficientForTrends, false);
});

test('modelManager runtime configuration updates cleanly without code changes', async () => {
  const before = getModelConfig();
  const updated = updateModelConfig(
    {
      autoSelect: false,
      primaryRoutineModel: 'gemini-3.5-flash-lite',
      primaryReasoningModel: 'gemini-4-hydrogen',
    },
    'jumi@teamain.org',
  );
  assert.equal(updated.autoSelect, false);
  assert.equal(updated.updatedBy, 'jumi@teamain.org');

  updateModelConfig({ autoSelect: before.autoSelect }, 'test-cleanup');

  const catalog = await discoverSupportedModels(false);
  assert.ok(catalog.length >= 2);
  const probe = await testModelAvailability('non-existent-model-id');
  assert.equal(probe.available, false);
});

test('RBAC helper enforces verified Platform Owner whitelist even when PLATFORM_OWNER_EMAILS is unset', () => {
  const saved = process.env.PLATFORM_OWNER_EMAILS;
  delete process.env.PLATFORM_OWNER_EMAILS;
  try {
    assert.equal(isPlatformOwnerEmail('jumi@teamain.org'), true);
    assert.equal(isPlatformOwnerEmail('random.user@gmail.com'), false);
  } finally {
    if (saved !== undefined) process.env.PLATFORM_OWNER_EMAILS = saved;
  }
});
