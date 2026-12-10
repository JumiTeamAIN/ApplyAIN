import React, { useState } from 'react';
import {
  ArrowRight,
  Compass,
  FileUp,
  Mail,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import type { PipelineAnalytics } from '../lib/analytics';
import { apiPostJson } from '../lib/apiClient';
import type {
  CandidateProfile,
  DiscoveryRunSummary,
  DiscoverySchedule,
  JobRecord,
  UserAccount,
  WorkspaceSection,
} from '../types/applyain';

interface DashboardViewProps {
  analytics: PipelineAnalytics;
  jobs: JobRecord[];
  profile: CandidateProfile;
  account: UserAccount | null;
  discoveryRuns: DiscoveryRunSummary[];
  discoverySchedule?: DiscoverySchedule;
  pendingReviewCount: number;
  isDemoMode: boolean;
  isSignedIn: boolean;
  onNavigate: (section: WorkspaceSection) => void;
  onUpdateGoals: (dailyGoal: number, weeklyGoal: number) => Promise<void>;
}

interface InsightItem {
  title: string;
  recommendation: string;
  evidenceLevel: 'sufficient' | 'insufficient_sample' | 'preliminary';
  caveat: string;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  analytics,
  jobs,
  profile,
  account,
  discoveryRuns,
  discoverySchedule,
  pendingReviewCount,
  isDemoMode,
  isSignedIn,
  onNavigate,
  onUpdateGoals,
}) => {
  const dailyGoal = account?.dailyGoal ?? 2;
  const weeklyGoal = account?.weeklyGoal ?? 10;

  const [editingGoals, setEditingGoals] = useState(false);
  const [draftDaily, setDraftDaily] = useState(dailyGoal);
  const [draftWeekly, setDraftWeekly] = useState(weeklyGoal);
  const [savingGoals, setSavingGoals] = useState(false);

  const [aiInsights, setAiInsights] = useState<InsightItem[] | null>(null);
  const [loadingInsights, setLoadingInsights] = useState(false);
  const [insightsError, setInsightsError] = useState('');

  const dailyPct = Math.min(100, Math.round((analytics.dailyAppliedCount / Math.max(1, dailyGoal)) * 100));
  const weeklyPct = Math.min(100, Math.round((analytics.weeklyAppliedCount / Math.max(1, weeklyGoal)) * 100));

  const priorityJobs = jobs
    .filter((j) => !j.isDuplicate && !j.archived && j.status !== 'Not interested')
    .sort((a, b) => {
      const sa = a.qualificationAnalysis?.manualOverrideScore ?? a.qualificationAnalysis?.score ?? 0;
      const sb = b.qualificationAnalysis?.manualOverrideScore ?? b.qualificationAnalysis?.score ?? 0;
      return sb - sa;
    })
    .slice(0, 6);

  const latestRun = discoveryRuns[0] || null;
  const profileNeedsVerification =
    Boolean(profile.resumeFileName || profile.fullName) && profile.verificationStatus !== 'verified';

  const handleSaveGoals = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGoals(true);
    try {
      await onUpdateGoals(
        Math.max(1, Math.min(100, Number(draftDaily) || 1)),
        Math.max(1, Math.min(500, Number(draftWeekly) || 5)),
      );
      setEditingGoals(false);
    } finally {
      setSavingGoals(false);
    }
  };

  const handleGenerateInsights = async () => {
    setLoadingInsights(true);
    setInsightsError('');
    try {
      const data = await apiPostJson<{ insights: InsightItem[] }>('/api/ai/career-insights', {
        metricsSummary: {
          totalDiscovered: analytics.totalDiscovered,
          qualifiedCount: analytics.qualifiedCount,
          appliedCount: analytics.appliedCount,
          interviewCount: analytics.interviewCount,
          rejectionCount: analytics.rejectionCount,
          offerCount: analytics.offerCount,
          interviewConversionRate: analytics.interviewConversionRate,
          employerResponseRate: analytics.employerResponseRate,
          rejectionRate: analytics.rejectionRate,
          topBarriers: analytics.topBarriers,
          byArrangement: analytics.byArrangement,
          byResumeVersion: analytics.byResumeVersion,
          bySearchProfile: analytics.bySearchProfile,
        },
      });
      setAiInsights(data.insights || []);
    } catch (error) {
      setInsightsError(
        error instanceof Error ? error.message : 'Could not generate AI insights.',
      );
    } finally {
      setLoadingInsights(false);
    }
  };

  const defaultInsights: InsightItem[] = [
    {
      title: 'Pipeline qualification selectivity',
      recommendation:
        analytics.conflictCount > 0
          ? `${analytics.conflictCount} discovered role${analytics.conflictCount === 1 ? ' has' : 's have'} mandatory preference conflicts. Filtering these early protects your application hours for the ${analytics.qualifiedCount} qualified opportunities.`
          : `You have ${analytics.qualifiedCount} qualified opportunities out of ${analytics.totalDiscovered} discovered listings.`,
      evidenceLevel: analytics.appliedCount >= 10 ? 'sufficient' : 'insufficient_sample',
      caveat: analytics.sampleSufficiency.message,
    },
    {
      title: 'Top recurring qualification gap',
      recommendation:
        analytics.topBarriers.length > 0
          ? `Most frequent barrier across evaluated roles: "${analytics.topBarriers[0].barrier}" (${analytics.topBarriers[0].count} postings). Consider targeting adjacent roles or highlighting transferable evidence.`
          : 'Evaluate discovered roles with the AI Qualification Engine to surface recurring skill or credential gaps.',
      evidenceLevel: analytics.totalDiscovered >= 5 ? 'preliminary' : 'insufficient_sample',
      caveat:
        'Frequency counts reflect currently stored postings and do not represent the broader market.',
    },
  ];

  const displayedInsights = aiInsights ?? defaultInsights;

  const kpiItems = [
    { label: 'Newly discovered', value: analytics.totalDiscovered, note: 'Active non-duplicate roles' },
    { label: 'Qualified opportunities', value: analytics.qualifiedCount, note: 'Eligible & score 65+' },
    { label: 'Saved opportunities', value: analytics.savedCount, note: 'Shortlisted for review' },
    { label: 'Applications submitted', value: analytics.appliedCount, note: `${analytics.dailyAppliedCount} today · ${analytics.weeklyAppliedCount} this week` },
    { label: 'Interviews requested', value: analytics.interviewCount, note: 'Requested, scheduled, or offer' },
    { label: 'Rejections received', value: analytics.rejectionCount, note: `${analytics.rejectionRate}% of submitted` },
    { label: 'Offers received', value: analytics.offerCount, note: 'Active or accepted offers' },
    { label: 'Awaiting response', value: analytics.awaitingResponseCount, note: `${analytics.employerResponseRate}% employer response rate` },
  ];

  return (
    <div className="space-y-8">
      {/* Header summary + primary actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 text-balance">
            Career Command Center
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            {isDemoMode
              ? 'Previewing fictional pipeline data across discovery, qualification matching, and application tracking.'
              : 'Your unified briefing across job discovery, verified qualifications, recruitment email intelligence, and application goals.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <FileUp className="w-3.5 h-3.5" />
            <span>{profileNeedsVerification ? 'Verify Profile' : 'Resume & Profile'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('emails')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>
              Sync Emails
              {pendingReviewCount > 0 ? ` (${pendingReviewCount} pending)` : ''}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('discovery')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Run Job Discovery</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Live Operational Briefing Strip */}
      <section
        aria-label="Daily Operations Status"
        className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200 text-xs"
      >
        <div
          onClick={() => onNavigate('discovery')}
          className="p-4 hover:bg-slate-50 cursor-pointer transition-colors space-y-1"
        >
          <div className="font-semibold text-slate-900">Proactive Discovery Status</div>
          {latestRun ? (
            <div className="text-slate-600">
              Last run {latestRun.createdAt.slice(0, 10)} ({latestRun.searchProfileName || 'Default'}):{' '}
              <span className="font-mono font-semibold text-slate-900">
                {latestRun.discoveredCount} found, {latestRun.qualifiedCount} qualified
              </span>
            </div>
          ) : (
            <div className="text-slate-600">
              {discoverySchedule?.enabled
                ? `Schedule enabled (${discoverySchedule.frequency} at ${discoverySchedule.preferredTime}). Click to run now.`
                : 'No discovery runs recorded yet. Open Job Discovery to run AI search.'}
            </div>
          )}
        </div>

        <div
          onClick={() => onNavigate('emails')}
          className="p-4 hover:bg-slate-50 cursor-pointer transition-colors space-y-1"
        >
          <div className="font-semibold text-slate-900">Recruitment Email Intelligence</div>
          <div className="text-slate-600">
            {account?.gmailConnected
              ? `Gmail linked (${account.gmailEmail || 'Read-only'})`
              : 'Gmail not linked (manual intake active)'}
            {' · '}
            <span
              className={`font-semibold ${
                pendingReviewCount > 0 ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {pendingReviewCount} pending manual review
            </span>
          </div>
        </div>

        <div
          onClick={() => onNavigate('profile')}
          className="p-4 hover:bg-slate-50 cursor-pointer transition-colors space-y-1"
        >
          <div className="font-semibold text-slate-900">Candidate Verification Readiness</div>
          <div className="text-slate-600">
            {profile.verificationStatus === 'verified' ? (
              <span className="text-emerald-700 font-medium">
                Verified ({profile.technicalSkills.length} technical skills indexed)
              </span>
            ) : profile.resumeFileName ? (
              <span className="text-amber-700 font-medium">
                Resume stored ({profile.resumeFileName}) — review &amp; verify profile
              </span>
            ) : (
              <span>Upload your PDF or DOCX resume to unlock tailored AI scoring.</span>
            )}
          </div>
        </div>
      </section>

      {/* 8 Core Pipeline KPIs in a clean hairline grid */}
      <section aria-label="Pipeline Summary Metrics" className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 divide-x-0 md:divide-x divide-slate-200">
          {kpiItems.slice(0, 4).map((item) => (
            <div key={item.label} className="p-5">
              <div className="text-xs font-medium text-slate-500">{item.label}</div>
              <div className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900">
                {item.value}
              </div>
              <div className="mt-1 text-xs text-slate-500">{item.note}</div>
            </div>
          ))}
        </div>
        <div className="border-t border-slate-200 grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 divide-x-0 md:divide-x divide-slate-200">
          {kpiItems.slice(4, 8).map((item) => (
            <div key={item.label} className="p-5">
              <div className="text-xs font-medium text-slate-500">{item.label}</div>
              <div className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900">
                {item.value}
              </div>
              <div className="mt-1 text-xs text-slate-500">{item.note}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Goals + Conversion Funnel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Daily & Weekly Application Goals */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Application Goals
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Manual submissions counted from your tracked applied dates.
              </p>
            </div>
            {!isDemoMode && isSignedIn && (
              <button
                type="button"
                onClick={() => {
                  setDraftDaily(dailyGoal);
                  setDraftWeekly(weeklyGoal);
                  setEditingGoals((prev) => !prev);
                }}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
              >
                {editingGoals ? 'Cancel' : 'Edit goals'}
              </button>
            )}
          </div>

          {editingGoals ? (
            <form onSubmit={(e) => void handleSaveGoals(e)} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-medium text-slate-700">
                  Daily goal
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={draftDaily}
                    onChange={(e) => setDraftDaily(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Weekly goal
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={draftWeekly}
                    onChange={(e) => setDraftWeekly(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={savingGoals}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
              >
                {savingGoals ? 'Saving...' : 'Save targets'}
              </button>
            </form>
          ) : (
            <div className="space-y-5">
              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-slate-700">Daily pace (last 24h)</span>
                  <span className="font-mono tabular-nums text-slate-900 font-semibold">
                    {analytics.dailyAppliedCount} / {dailyGoal} ({dailyPct}%)
                  </span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all"
                    style={{ width: `${dailyPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-slate-700">Weekly pace (last 7d)</span>
                  <span className="font-mono tabular-nums text-slate-900 font-semibold">
                    {analytics.weeklyAppliedCount} / {weeklyGoal} ({weeklyPct}%)
                  </span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 transition-all"
                    style={{ width: `${weeklyPct}%` }}
                  />
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Application Conversion Analytics */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Application Conversion Analytics
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {analytics.sampleSufficiency.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
            >
              Full analytics
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-1">
            <div className="border-t border-slate-200 pt-3">
              <div className="text-xs text-slate-500">Interview conversion</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-semibold text-slate-900">
                {analytics.interviewConversionRate}%
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {analytics.interviewCount} of {analytics.appliedCount} applied
              </div>
            </div>
            <div className="border-t border-slate-200 pt-3">
              <div className="text-xs text-slate-500">Rejection rate</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-semibold text-slate-900">
                {analytics.rejectionRate}%
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {analytics.rejectionCount} closed negative
              </div>
            </div>
            <div className="border-t border-slate-200 pt-3">
              <div className="text-xs text-slate-500">Avg. response time</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-semibold text-slate-900">
                {analytics.avgResponseDays !== null ? `${analytics.avgResponseDays}d` : '—'}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {analytics.responseSampleSize} timed response{analytics.responseSampleSize === 1 ? '' : 's'}
              </div>
            </div>
            <div className="border-t border-slate-200 pt-3">
              <div className="text-xs text-slate-500">Mandatory conflicts</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-semibold text-slate-900">
                {analytics.conflictCount}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Filtered by restrictions</div>
            </div>
          </div>
        </section>
      </div>

      {/* AI-Generated Career Insights */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-600" />
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                AI Daily Career Briefing &amp; Insights
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Evidence-backed recommendations distinguishing observed facts from hypotheses.
              </p>
            </div>
          </div>
          {isSignedIn && (
            <button
              type="button"
              onClick={() => void handleGenerateInsights()}
              disabled={loadingInsights}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingInsights ? 'animate-spin' : ''}`} />
              <span>{loadingInsights ? 'Analyzing...' : 'Refresh with Gemini'}</span>
            </button>
          )}
        </div>

        {insightsError && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {insightsError}
          </div>
        )}

        <div className="divide-y divide-slate-200">
          {displayedInsights.map((insight) => (
            <div key={insight.title} className="py-4 first:pt-1 last:pb-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-slate-900">{insight.title}</span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span
                  className={`text-xs font-medium ${
                    insight.evidenceLevel === 'sufficient'
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                  }`}
                >
                  {insight.evidenceLevel === 'sufficient'
                    ? 'Sufficient sample'
                    : insight.evidenceLevel === 'preliminary'
                      ? 'Preliminary signal'
                      : 'Insufficient sample size'}
                </span>
              </div>
              <p className="text-sm text-slate-700 leading-relaxed">{insight.recommendation}</p>
              <p className="text-xs text-slate-500">{insight.caveat}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Priority Opportunities Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Top Evaluated Opportunities
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Ranked by verified qualification score and restriction eligibility.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('tracker')}
            className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
          >
            Open tracker
          </button>
        </div>

        {priorityJobs.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm text-slate-600">
              No job opportunities in this workspace yet. Run AI Job Discovery or add a posting URL to get started.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('discovery')}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
            >
              Discover opportunities
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/60">
                  <th className="py-3 px-6">Role &amp; Employer</th>
                  <th className="py-3 px-4">Arrangement</th>
                  <th className="py-3 px-4">Compensation</th>
                  <th className="py-3 px-4 text-right">Match</th>
                  <th className="py-3 px-6 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {priorityJobs.map((job) => {
                  const score =
                    job.qualificationAnalysis?.manualOverrideScore ??
                    job.qualificationAnalysis?.score;
                  const eligible = job.qualificationAnalysis?.eligible ?? true;
                  return (
                    <tr
                      key={job.id}
                      onClick={() => onNavigate('tracker')}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-3.5 px-6">
                        <div className="font-medium text-slate-900">{job.title}</div>
                        <div className="text-xs text-slate-500">
                          {job.employer} <span aria-hidden="true">·</span> {job.location}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600">{job.workArrangement}</td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-slate-700">
                        {job.salaryDisclosed && (job.salaryMin || job.salaryMax)
                          ? `${job.salaryCurrency || 'USD'} ${(job.salaryMin || 0).toLocaleString()}–${(job.salaryMax || 0).toLocaleString()}`
                          : 'Undisclosed'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs font-semibold">
                        {score !== undefined ? (
                          <span className={eligible ? 'text-slate-900' : 'text-red-700'}>
                            {score}% {!eligible && '(Conflict)'}
                          </span>
                        ) : (
                          <span className="text-slate-400">Pending</span>
                        )}
                      </td>
                      <td className="py-3.5 px-6 text-right text-xs font-medium text-slate-700">
                        {job.status}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
