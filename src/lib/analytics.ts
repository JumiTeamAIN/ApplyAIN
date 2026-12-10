import type { JobRecord, RecruitmentEmail } from '../types/applyain';

export interface PipelineAnalytics {
  totalDiscovered: number;
  qualifiedCount: number;
  savedCount: number;
  appliedCount: number;
  awaitingResponseCount: number;
  interviewCount: number;
  rejectionCount: number;
  offerCount: number;
  conflictCount: number;
  interviewConversionRate: number;
  rejectionRate: number;
  employerResponseRate: number;
  avgResponseDays: number | null;
  responseSampleSize: number;
  dailyAppliedCount: number;
  weeklyAppliedCount: number;
  byArrangement: Array<{ label: string; total: number; interviews: number; rate: number }>;
  byResumeVersion: Array<{ version: string; applied: number; interviews: number; rejections: number }>;
  bySource: Array<{ source: string; total: number; qualified: number; interviews: number }>;
  bySearchProfile: Array<{
    profileName: string;
    total: number;
    qualified: number;
    applied: number;
    interviews: number;
    rejections: number;
  }>;
  frequentlyRequestedSkills: Array<{ skill: string; count: number }>;
  topBarriers: Array<{ barrier: string; count: number }>;
  compensationStats: {
    disclosedCount: number;
    undisclosedCount: number;
    minDisclosed: number | null;
    maxDisclosed: number | null;
    medianMidpoint: number | null;
  };
  sampleSufficiency: {
    isSufficientForTrends: boolean;
    message: string;
  };
}

const SUBMITTED_STATUSES = new Set([
  'Applied',
  'Under review',
  'Assessment requested',
  'Interview requested',
  'Interview scheduled',
  'Rejected',
  'Offer received',
  'Withdrawn',
  'Position closed',
]);

const EMPLOYER_RESPONDED_STATUSES = new Set([
  'Under review',
  'Assessment requested',
  'Interview requested',
  'Interview scheduled',
  'Rejected',
  'Offer received',
]);

const INTERVIEW_STATUSES = new Set([
  'Interview requested',
  'Interview scheduled',
  'Offer received',
]);

const AWAITING_STATUSES = new Set(['Applied', 'Under review', 'Assessment requested']);

export function computePipelineAnalytics(
  jobs: JobRecord[],
  emails: RecruitmentEmail[],
): PipelineAnalytics {
  const nonDuplicateJobs = jobs.filter((j) => !j.isDuplicate);
  const totalDiscovered = nonDuplicateJobs.length;

  const qualifiedCount = nonDuplicateJobs.filter((j) => {
    const score =
      j.qualificationAnalysis?.manualOverrideScore ?? j.qualificationAnalysis?.score ?? 0;
    const eligible = j.qualificationAnalysis?.eligible ?? true;
    return eligible && score >= 65 && j.status !== 'Qualification conflict';
  }).length;

  const savedCount = nonDuplicateJobs.filter((j) => j.status === 'Saved').length;
  const submittedJobs = nonDuplicateJobs.filter((j) => SUBMITTED_STATUSES.has(j.status));
  const appliedCount = submittedJobs.length;
  const awaitingResponseCount = nonDuplicateJobs.filter((j) =>
    AWAITING_STATUSES.has(j.status),
  ).length;
  const interviewCount = nonDuplicateJobs.filter((j) =>
    INTERVIEW_STATUSES.has(j.status),
  ).length;
  const rejectionCount = nonDuplicateJobs.filter((j) => j.status === 'Rejected').length;
  const offerCount = nonDuplicateJobs.filter((j) => j.status === 'Offer received').length;
  const respondedCount = submittedJobs.filter((j) =>
    EMPLOYER_RESPONDED_STATUSES.has(j.status),
  ).length;
  const conflictCount = nonDuplicateJobs.filter(
    (j) =>
      j.status === 'Qualification conflict' ||
      (j.qualificationAnalysis?.mandatoryConflicts?.length ?? 0) > 0,
  ).length;

  const interviewConversionRate =
    appliedCount > 0 ? Math.round((interviewCount / appliedCount) * 100) : 0;
  const rejectionRate =
    appliedCount > 0 ? Math.round((rejectionCount / appliedCount) * 100) : 0;
  const employerResponseRate =
    appliedCount > 0 ? Math.round((respondedCount / appliedCount) * 100) : 0;

  // Daily and weekly application counts
  const nowMs = Date.now();
  const oneDayMs = 24 * 60 * 60 * 1000;
  const sevenDaysMs = 7 * oneDayMs;
  const dailyAppliedCount = submittedJobs.filter((j) => {
    if (!j.appliedAt) return false;
    const t = Date.parse(j.appliedAt);
    return !Number.isNaN(t) && nowMs - t <= oneDayMs;
  }).length;
  const weeklyAppliedCount = submittedJobs.filter((j) => {
    if (!j.appliedAt) return false;
    const t = Date.parse(j.appliedAt);
    return !Number.isNaN(t) && nowMs - t <= sevenDaysMs;
  }).length;

  // Response time calculation from appliedAt -> recruitment email receivedAt
  const responseDeltas: number[] = [];
  for (const email of emails) {
    if (!email.matchedJobId || email.classification === 'application_confirmation') continue;
    const job = nonDuplicateJobs.find((j) => j.id === email.matchedJobId);
    if (!job?.appliedAt) continue;
    const appliedMs = Date.parse(job.appliedAt);
    const emailMs = Date.parse(email.receivedAt);
    if (!Number.isNaN(appliedMs) && !Number.isNaN(emailMs) && emailMs >= appliedMs) {
      responseDeltas.push((emailMs - appliedMs) / oneDayMs);
    }
  }
  const avgResponseDays =
    responseDeltas.length > 0
      ? Number(
          (responseDeltas.reduce((acc, v) => acc + v, 0) / responseDeltas.length).toFixed(1),
        )
      : null;

  // By work arrangement
  const arrangementMap = new Map<string, { total: number; interviews: number }>();
  for (const job of submittedJobs) {
    const key = job.workArrangement || 'Unspecified';
    const curr = arrangementMap.get(key) || { total: 0, interviews: 0 };
    curr.total += 1;
    if (INTERVIEW_STATUSES.has(job.status)) curr.interviews += 1;
    arrangementMap.set(key, curr);
  }
  const byArrangement = Array.from(arrangementMap.entries()).map(([label, stats]) => ({
    label,
    total: stats.total,
    interviews: stats.interviews,
    rate: stats.total > 0 ? Math.round((stats.interviews / stats.total) * 100) : 0,
  }));

  // By resume version
  const resumeMap = new Map<
    string,
    { applied: number; interviews: number; rejections: number }
  >();
  for (const job of submittedJobs) {
    const version = job.resumeVersionUsed || 'Primary Verified Resume';
    const curr = resumeMap.get(version) || { applied: 0, interviews: 0, rejections: 0 };
    curr.applied += 1;
    if (INTERVIEW_STATUSES.has(job.status)) curr.interviews += 1;
    if (job.status === 'Rejected') curr.rejections += 1;
    resumeMap.set(version, curr);
  }
  const byResumeVersion = Array.from(resumeMap.entries()).map(([version, stats]) => ({
    version,
    ...stats,
  }));

  // By discovery source
  const sourceMap = new Map<
    string,
    { total: number; qualified: number; interviews: number }
  >();
  for (const job of nonDuplicateJobs) {
    const source = job.originalSource || 'Manual Entry';
    const curr = sourceMap.get(source) || { total: 0, qualified: 0, interviews: 0 };
    curr.total += 1;
    const score =
      job.qualificationAnalysis?.manualOverrideScore ?? job.qualificationAnalysis?.score ?? 0;
    if ((job.qualificationAnalysis?.eligible ?? true) && score >= 65) curr.qualified += 1;
    if (INTERVIEW_STATUSES.has(job.status)) curr.interviews += 1;
    sourceMap.set(source, curr);
  }
  const bySource = Array.from(sourceMap.entries())
    .map(([source, stats]) => ({ source, ...stats }))
    .sort((a, b) => b.total - a.total);

  // By search profile
  const spMap = new Map<
    string,
    { total: number; qualified: number; applied: number; interviews: number; rejections: number }
  >();
  for (const job of nonDuplicateJobs) {
    const profileName = job.searchProfileName || 'Default Career Preferences';
    const curr = spMap.get(profileName) || {
      total: 0,
      qualified: 0,
      applied: 0,
      interviews: 0,
      rejections: 0,
    };
    curr.total += 1;
    const score =
      job.qualificationAnalysis?.manualOverrideScore ?? job.qualificationAnalysis?.score ?? 0;
    if ((job.qualificationAnalysis?.eligible ?? true) && score >= 65) curr.qualified += 1;
    if (SUBMITTED_STATUSES.has(job.status)) curr.applied += 1;
    if (INTERVIEW_STATUSES.has(job.status)) curr.interviews += 1;
    if (job.status === 'Rejected') curr.rejections += 1;
    spMap.set(profileName, curr);
  }
  const bySearchProfile = Array.from(spMap.entries())
    .map(([profileName, stats]) => ({ profileName, ...stats }))
    .sort((a, b) => b.total - a.total);

  // Frequently requested skills / qualifications
  const skillFreqMap = new Map<string, number>();
  for (const job of nonDuplicateJobs) {
    for (const s of job.qualificationAnalysis?.matchingSkills || []) {
      skillFreqMap.set(s, (skillFreqMap.get(s) || 0) + 1);
    }
    for (const req of (job.requiredQualifications || []).slice(0, 6)) {
      const normalized = req.slice(0, 64).trim();
      if (normalized) {
        skillFreqMap.set(normalized, (skillFreqMap.get(normalized) || 0) + 1);
      }
    }
  }
  const frequentlyRequestedSkills = Array.from(skillFreqMap.entries())
    .map(([skill, count]) => ({ skill, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  // Top qualification barriers
  const barrierMap = new Map<string, number>();
  for (const job of nonDuplicateJobs) {
    for (const missing of job.qualificationAnalysis?.missingQualifications || []) {
      barrierMap.set(missing, (barrierMap.get(missing) || 0) + 1);
    }
    for (const conflict of job.qualificationAnalysis?.mandatoryConflicts || []) {
      barrierMap.set(conflict, (barrierMap.get(conflict) || 0) + 1);
    }
  }
  const topBarriers = Array.from(barrierMap.entries())
    .map(([barrier, count]) => ({ barrier, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  // Compensation stats (strictly disclosed only)
  const disclosedJobs = nonDuplicateJobs.filter(
    (j) => j.salaryDisclosed && (j.salaryMin || j.salaryMax),
  );
  const mins = disclosedJobs.map((j) => j.salaryMin || j.salaryMax || 0).filter((v) => v > 0);
  const maxs = disclosedJobs.map((j) => j.salaryMax || j.salaryMin || 0).filter((v) => v > 0);
  const midpoints = disclosedJobs
    .map((j) => {
      const lo = j.salaryMin || j.salaryMax || 0;
      const hi = j.salaryMax || j.salaryMin || 0;
      return (lo + hi) / 2;
    })
    .filter((v) => v > 0)
    .sort((a, b) => a - b);

  const medianMidpoint =
    midpoints.length > 0
      ? Math.round(midpoints[Math.floor(midpoints.length / 2)])
      : null;

  const isSufficientForTrends = appliedCount >= 10;
  const sampleSizeMessage =
    appliedCount === 0
      ? 'No applications submitted yet. Submit and track applications to measure conversion rates.'
      : appliedCount < 10
        ? `Small sample size (${appliedCount} submitted application${appliedCount === 1 ? '' : 's'}). Treat conversion percentages and category trends as preliminary until at least 10–15 applications are recorded.`
        : `Sample size of ${appliedCount} submitted applications provides directional signal across stages, search profiles, and sources.`;

  return {
    totalDiscovered,
    qualifiedCount,
    savedCount,
    appliedCount,
    awaitingResponseCount,
    interviewCount,
    rejectionCount,
    offerCount,
    conflictCount,
    interviewConversionRate,
    rejectionRate,
    employerResponseRate,
    avgResponseDays,
    responseSampleSize: responseDeltas.length,
    dailyAppliedCount,
    weeklyAppliedCount,
    byArrangement,
    byResumeVersion,
    bySource,
    bySearchProfile,
    frequentlyRequestedSkills,
    topBarriers,
    compensationStats: {
      disclosedCount: disclosedJobs.length,
      undisclosedCount: totalDiscovered - disclosedJobs.length,
      minDisclosed: mins.length > 0 ? Math.min(...mins) : null,
      maxDisclosed: maxs.length > 0 ? Math.max(...maxs) : null,
      medianMidpoint,
    },
    sampleSufficiency: {
      isSufficientForTrends,
      message: sampleSizeMessage,
    },
  };
}
