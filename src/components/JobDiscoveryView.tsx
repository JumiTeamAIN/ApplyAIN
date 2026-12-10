import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Compass,
  ExternalLink,
  Globe,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { apiPostJson } from '../lib/apiClient';
import type {
  CandidateProfile,
  CareerPreferencesMap,
  DiscoveryRunSummary,
  DiscoverySchedule,
  EducationCategory,
  JobRecord,
  JobStatus,
  PostingAvailabilityStatus,
  QualificationAnalysis,
  SearchProfile,
  WorkArrangement,
} from '../types/applyain';

interface DiscoveredJobPayload {
  employer: string;
  title: string;
  location: string;
  workArrangement: WorkArrangement;
  employmentType?: string;
  salaryDisclosed: boolean;
  salaryMin?: number;
  salaryMax?: number;
  salaryCurrency?: string;
  description: string;
  requiredQualifications: string[];
  preferredQualifications: string[];
  educationRequirements: string;
  educationCategory: EducationCategory;
  postingUrl?: string;
  applicationUrl: string;
  originalSource: string;
  additionalSources?: string[];
  requisitionId?: string;
  postingDate?: string;
  dateDiscovered: string;
  dateLastVerified: string;
  postingStatus?: PostingAvailabilityStatus;
  verificationNote?: string;
  isRepost?: boolean;
  repostedFromJobId?: string;
  isExpired: boolean;
}

interface ProactiveDiscoveryResponse {
  queriesExecuted: string[];
  sourcesUsed: string[];
  discoveredCount: number;
  qualifiedCount: number;
  reviewRequiredCount: number;
  duplicateExcludedCount: number;
  restrictionExcludedCount: number;
  expiredCount: number;
  sourceFailureCount: number;
  consolidatedDuplicates: Array<{ existingJobId: string; newSource: string }>;
  leads: Array<{
    job: DiscoveredJobPayload;
    qualification: QualificationAnalysis;
    bucket: 'qualified' | 'review_required' | 'restriction_conflict';
  }>;
  modelUsed: string;
}

function assertDiscoveryOutcome(value: unknown): asserts value is ProactiveDiscoveryResponse {
  const v = value as Partial<ProactiveDiscoveryResponse> | null;
  const counters = ['discoveredCount', 'qualifiedCount', 'reviewRequiredCount', 'duplicateExcludedCount', 'restrictionExcludedCount', 'expiredCount', 'sourceFailureCount'] as const;
  if (!v || !Array.isArray(v.leads) || !Array.isArray(v.consolidatedDuplicates) ||
      !Array.isArray(v.queriesExecuted) || !Array.isArray(v.sourcesUsed) ||
      typeof v.modelUsed !== 'string' ||
      !counters.every(key => typeof v[key] === 'number' && Number.isFinite(v[key])) ||
      !v.leads.every(lead => lead && typeof lead.job?.applicationUrl === 'string' &&
        typeof lead.job.title === 'string' && typeof lead.job.employer === 'string' &&
        typeof lead.qualification?.eligible === 'boolean' &&
        Array.isArray(lead.qualification.mandatoryConflicts) &&
        ['qualified', 'review_required', 'restriction_conflict'].includes(lead.bucket))) {
    throw new Error('Job discovery returned an incomplete response. Verify the latest backend is running and retry. Existing leads have not been replaced.');
  }
}

interface JobDiscoveryViewProps {
  profile: CandidateProfile;
  preferences: CareerPreferencesMap;
  searchProfiles: SearchProfile[];
  discoverySchedule?: DiscoverySchedule;
  discoveryRuns: DiscoveryRunSummary[];
  existingJobs: JobRecord[];
  isDemoMode: boolean;
  isSignedIn: boolean;
  onSaveDiscoveredJob: (
    payload: DiscoveredJobPayload,
    isDuplicate: boolean,
    duplicateOfJobId: string | null,
    runQualification: boolean,
    precomputedQualification?: QualificationAnalysis,
    searchProfileMeta?: { id?: string; name?: string },
  ) => Promise<JobRecord | void>;
  onConsolidateDuplicates: (items: Array<{ existingJobId: string; newSource: string }>) => Promise<void>;
  onRecordDiscoveryRun: (run: Omit<DiscoveryRunSummary, 'id' | 'ownerId' | 'createdAt'>) => Promise<void>;
  onSaveSchedule?: (schedule: DiscoverySchedule) => Promise<void>;
  onVerifyExistingJob: (job: JobRecord) => Promise<void>;
  onQuickStatusChange?: (job: JobRecord, toStatus: JobStatus) => Promise<void>;
}

export const JobDiscoveryView: React.FC<JobDiscoveryViewProps> = ({
  profile,
  preferences,
  searchProfiles,
  discoverySchedule,
  discoveryRuns,
  existingJobs,
  isDemoMode,
  isSignedIn,
  onSaveDiscoveredJob,
  onConsolidateDuplicates,
  onRecordDiscoveryRun,
  onSaveSchedule,
  onVerifyExistingJob,
}) => {
  // Proactive AI Discovery state
  const enabledSearchProfiles = useMemo(
    () => searchProfiles.filter((sp) => sp.enabled),
    [searchProfiles],
  );
  const [selectedSearchProfileId, setSelectedSearchProfileId] = useState<string>('default');
  const [maxLeads, setMaxLeads] = useState<number>(8);
  const [minThreshold, setMinThreshold] = useState<number>(60);
  const [aiDiscovering, setAiDiscovering] = useState(false);
  const [aiStageText, setAiStageText] = useState('');
  const [lastOutcome, setLastOutcome] = useState<ProactiveDiscoveryResponse | null>(null);
  const [savedLeadKeys, setSavedLeadKeys] = useState<Record<string, boolean>>({});

  // Daily Discovery Schedule state
  const [showSchedulePanel, setShowSchedulePanel] = useState(false);
  const [schedDraft, setSchedDraft] = useState<DiscoverySchedule | undefined>(discoverySchedule);
  const [savingSched, setSavingSched] = useState(false);
  const [runningScheduledNow, setRunningScheduledNow] = useState(false);

  React.useEffect(() => {
    setSchedDraft(discoverySchedule);
  }, [discoverySchedule]);

  // Collapsible manual/secondary import tools
  const [showManualTools, setShowManualTools] = useState(false);
  const [mode, setMode] = useState<'url' | 'paste' | 'connector'>('url');
  const [jobUrl, setJobUrl] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [pasteUrl, setPasteUrl] = useState('');
  const [pasteEmployer, setPasteEmployer] = useState('');
  const [pasteTitle, setPasteTitle] = useState('');
  const [connectorId, setConnectorId] = useState<'greenhouse' | 'lever'>('greenhouse');
  const [boardSlug, setBoardSlug] = useState('');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  const [previewItems, setPreviewItems] = useState<
    Array<{
      job: DiscoveredJobPayload;
      isDuplicate: boolean;
      duplicateOfJobId: string | null;
    }>
  >([]);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  const activeSearchProfile = useMemo(
    () => enabledSearchProfiles.find((sp) => sp.id === selectedSearchProfileId),
    [enabledSearchProfiles, selectedSearchProfileId],
  );
  const effectiveSearchPrefs = activeSearchProfile?.preferences || preferences;
  const effectiveProfileLabel = activeSearchProfile?.name || 'Default Career Preferences';

  const requireLiveAuth = () => {
    if (isDemoMode || !isSignedIn) {
      setErrorMsg(
        'Switch to Live Workspace and sign in with Google to run AI job discovery or import live postings.',
      );
      return false;
    }
    return true;
  };

  const handleRunProactiveDiscovery = async (isFindMore: boolean) => {
    if (!requireLiveAuth()) return;
    setAiDiscovering(true);
    setErrorMsg('');
    setNoticeMsg('');
    setAiStageText(
      isFindMore
        ? 'Generating fresh search angles and adjacent role queries excluding existing leads...'
        : 'Synthesizing search queries from your profile & career restrictions...',
    );

    try {
      const outcome = await apiPostJson<ProactiveDiscoveryResponse>('/api/discovery/proactive', {
        profile,
        preferences: effectiveSearchPrefs,
        existingJobs,
        maxLeads,
        minThreshold,
        searchProfileId: activeSearchProfile?.id,
        searchProfileName: effectiveProfileLabel,
        isFindMore,
      });

      assertDiscoveryOutcome(outcome);
      setAiStageText('Consolidating duplicates and saving discovered opportunities...');

      if (outcome.consolidatedDuplicates && outcome.consolidatedDuplicates.length > 0) {
        await onConsolidateDuplicates(outcome.consolidatedDuplicates);
      }

      // Persist unique discovered leads directly to Firestore job lead index
      const newlySavedMap: Record<string, boolean> = {};
      for (const lead of outcome.leads) {
        await onSaveDiscoveredJob(
          lead.job,
          false,
          lead.job.repostedFromJobId || null,
          false,
          lead.qualification,
          {
            id: activeSearchProfile?.id,
            name: effectiveProfileLabel,
          },
        );
        newlySavedMap[lead.job.applicationUrl] = true;
      }
      setSavedLeadKeys(newlySavedMap);

      await onRecordDiscoveryRun({
        trigger: isFindMore ? 'find_more' : 'manual',
        searchProfileId: activeSearchProfile?.id,
        searchProfileName: effectiveProfileLabel,
        queriesExecuted: outcome.queriesExecuted,
        sourcesUsed: outcome.sourcesUsed,
        discoveredCount: outcome.discoveredCount,
        qualifiedCount: outcome.qualifiedCount,
        reviewRequiredCount: outcome.reviewRequiredCount,
        duplicateExcludedCount: outcome.duplicateExcludedCount,
        restrictionExcludedCount: outcome.restrictionExcludedCount,
        expiredCount: outcome.expiredCount,
        sourceFailureCount: outcome.sourceFailureCount,
      });

      setLastOutcome(outcome);
      if (outcome.leads.length === 0) {
        setNoticeMsg(
          'Search completed, but no new non-duplicate postings matched your criteria in this run. Try "Find More Jobs" or broaden location/titles in Career Preferences.',
        );
      } else {
        setNoticeMsg(
          `Saved ${outcome.leads.length} new job opportunities (${outcome.qualifiedCount} qualified, ${outcome.reviewRequiredCount} needing review).`,
        );
      }
    } catch (error) {
      setErrorMsg(
        error instanceof Error
          ? error.message
          : 'Proactive job discovery could not complete right now. Existing records were preserved.',
      );
    } finally {
      setAiDiscovering(false);
      setAiStageText('');
    }
  };

  const computeNextRunIso = (sched: DiscoverySchedule): string => {
    if (!sched.enabled) return '';
    const next = new Date();
    const [hh, mm] = (sched.preferredTime || '08:00').split(':').map((n) => Number(n) || 0);
    next.setHours(hh, mm, 0, 0);
    if (next.getTime() <= Date.now()) {
      next.setDate(next.getDate() + (sched.frequency === 'weekly' ? 7 : 1));
    }
    return next.toISOString();
  };

  const toggleScheduleProfileId = (id: string) => {
    if (!schedDraft) return;
    const exists = schedDraft.activeSearchProfileIds.includes(id);
    const nextIds = exists
      ? schedDraft.activeSearchProfileIds.filter((item) => item !== id)
      : [...schedDraft.activeSearchProfileIds, id];
    setSchedDraft({ ...schedDraft, activeSearchProfileIds: nextIds });
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireLiveAuth() || !schedDraft || !onSaveSchedule) return;
    setSavingSched(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const updated: DiscoverySchedule = {
        ...schedDraft,
        nextRunAt: computeNextRunIso(schedDraft),
      };
      await onSaveSchedule(updated);
      setNoticeMsg('Saved scheduled daily discovery settings.');
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Could not save discovery schedule.',
      );
    } finally {
      setSavingSched(false);
    }
  };

  const handleRunScheduleNow = async () => {
    if (!requireLiveAuth() || !schedDraft) return;
    setRunningScheduledNow(true);
    setErrorMsg('');
    setNoticeMsg('');

    try {
      const selectedIds = new Set(schedDraft.activeSearchProfileIds);
      const customTargets = enabledSearchProfiles
        .filter((sp) => selectedIds.size === 0 || selectedIds.has(sp.id))
        .map((sp) => ({
          id: sp.id,
          name: sp.name,
          preferences: sp.preferences,
        }));

      const targets =
        customTargets.length > 0 && !selectedIds.has('default')
          ? customTargets
          : [
              {
                id: 'default',
                name: 'Default Career Preferences',
                preferences,
              },
              ...customTargets,
            ];

      const res = await apiPostJson<{
        runs: Array<{
          searchProfileId: string;
          searchProfileName: string;
          outcome: ProactiveDiscoveryResponse;
        }>;
      }>('/api/discovery/scheduled-run', {
        profile,
        searchProfiles: targets,
        existingJobs,
        maxLeadsPerSearch: schedDraft.maxLeadsPerSearch,
        minQualificationThreshold: schedDraft.minQualificationThreshold,
      });

      let totalSaved = 0;
      let totalQualified = 0;
      if (!Array.isArray(res.runs)) throw new Error('Scheduled discovery returned an incomplete response. Please retry.');
      for (const item of res.runs) assertDiscoveryOutcome(item?.outcome);
      for (const item of res.runs) {
        if (item.outcome.consolidatedDuplicates?.length > 0) {
          await onConsolidateDuplicates(item.outcome.consolidatedDuplicates);
        }
        for (const lead of item.outcome.leads) {
          await onSaveDiscoveredJob(
            lead.job,
            false,
            lead.job.repostedFromJobId || null,
            false,
            lead.qualification,
            {
              id: item.searchProfileId === 'default' ? undefined : item.searchProfileId,
              name: item.searchProfileName,
            },
          );
          totalSaved += 1;
        }
        totalQualified += item.outcome.qualifiedCount;

        await onRecordDiscoveryRun({
          trigger: 'scheduled',
          searchProfileId: item.searchProfileId === 'default' ? undefined : item.searchProfileId,
          searchProfileName: item.searchProfileName,
          queriesExecuted: item.outcome.queriesExecuted,
          sourcesUsed: item.outcome.sourcesUsed,
          discoveredCount: item.outcome.discoveredCount,
          qualifiedCount: item.outcome.qualifiedCount,
          reviewRequiredCount: item.outcome.reviewRequiredCount,
          duplicateExcludedCount: item.outcome.duplicateExcludedCount,
          restrictionExcludedCount: item.outcome.restrictionExcludedCount,
          expiredCount: item.outcome.expiredCount,
          sourceFailureCount: item.outcome.sourceFailureCount,
        });
      }

      if (onSaveSchedule) {
        await onSaveSchedule({
          ...schedDraft,
          lastRunAt: new Date().toISOString(),
          nextRunAt: computeNextRunIso(schedDraft),
          lastRunStatus: `Completed (${totalSaved} new opportunities, ${totalQualified} qualified)`,
        });
      }

      setNoticeMsg(
        `Scheduled discovery executed across ${res.runs.length} profile${res.runs.length === 1 ? '' : 's'}: saved ${totalSaved} new leads (${totalQualified} qualified).`,
      );
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Scheduled discovery execution failed.',
      );
    } finally {
      setRunningScheduledNow(false);
    }
  };

  const handleImportUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireLiveAuth()) return;
    setLoading(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const res = await apiPostJson<{
        job: DiscoveredJobPayload;
        isDuplicate: boolean;
        duplicateOfJobId: string | null;
      }>('/api/discovery/import-url', {
        url: jobUrl,
        existingJobs,
      });
      setPreviewItems([res]);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Failed to import job URL.');
    } finally {
      setLoading(false);
    }
  };

  const handleParseText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireLiveAuth()) return;
    setLoading(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const res = await apiPostJson<{
        job: DiscoveredJobPayload;
        isDuplicate: boolean;
        duplicateOfJobId: string | null;
      }>('/api/discovery/parse-text', {
        rawText: pasteText,
        applicationUrl: pasteUrl,
        employerHint: pasteEmployer,
        titleHint: pasteTitle,
        existingJobs,
      });
      setPreviewItems([res]);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Failed to parse posting text.');
    } finally {
      setLoading(false);
    }
  };

  const handleQueryConnector = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireLiveAuth()) return;
    setLoading(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const res = await apiPostJson<{
        connector: string;
        results: Array<{
          job: DiscoveredJobPayload;
          isDuplicate: boolean;
          duplicateOfJobId: string | null;
        }>;
      }>('/api/discovery/connector', {
        connectorId,
        boardSlug,
        existingJobs,
      });
      setPreviewItems(res.results || []);
      if ((res.results || []).length === 0) {
        setNoticeMsg('No active postings returned for that board slug.');
      }
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Board query failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleAddPreviewItem = async (
    item: {
      job: DiscoveredJobPayload;
      isDuplicate: boolean;
      duplicateOfJobId: string | null;
    },
    runQualification: boolean,
  ) => {
    setLoading(true);
    setErrorMsg('');
    try {
      await onSaveDiscoveredJob(
        item.job,
        item.isDuplicate,
        item.duplicateOfJobId,
        runQualification,
        undefined,
        { id: activeSearchProfile?.id, name: effectiveProfileLabel },
      );
      setPreviewItems((prev) => prev.filter((p) => p !== item));
      setNoticeMsg(
        runQualification
          ? `Added "${item.job.title}" and evaluated qualification match.`
          : `Added "${item.job.title}" to your tracker.`,
      );
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not save job record.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Proactive AI Job Discovery
        </h2>
        <p className="text-sm text-slate-600 mt-1">
          Discover real, active job opportunities aligned to your verified profile, transferable skills, and restrictions using Google Search grounding.
        </p>
      </div>

      {profile.verificationStatus !== 'verified' && (
        <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Candidate profile is not yet verified.</span> AI discovery will still use your draft profile and Career Preferences, but confirming your credentials in Candidate Profile produces more accurate qualification scoring.
          </div>
        </div>
      )}

      {/* Primary AI Discovery Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-slate-900">
              <Compass className="w-5 h-5 text-blue-600" />
              <h3 className="font-display text-base font-semibold">
                AI Opportunity Search Engine
              </h3>
            </div>
            <p className="text-xs text-slate-600">
              Targets{' '}
              <span className="font-medium text-slate-800">
                {effectiveSearchPrefs.targetJobTitles.value.join(', ') ||
                  profile.headline ||
                  'matching roles from your profile'}
              </span>
              {' · '}
              {effectiveSearchPrefs.workArrangements.value.join('/') || 'Any arrangement'}
              {effectiveSearchPrefs.geographicLocation.value.cityRegion
                ? ` · ${effectiveSearchPrefs.geographicLocation.value.cityRegion}`
                : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={aiDiscovering}
              onClick={() => void handleRunProactiveDiscovery(false)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Sparkles className={`w-4 h-4 ${aiDiscovering ? 'animate-pulse' : ''}`} />
              <span>{aiDiscovering ? 'Discovering...' : 'Find New Opportunities'}</span>
            </button>

            {existingJobs.length > 0 && (
              <button
                type="button"
                disabled={aiDiscovering}
                onClick={() => void handleRunProactiveDiscovery(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${aiDiscovering ? 'animate-spin' : ''}`} />
                <span>Find More Jobs</span>
              </button>
            )}
          </div>
        </div>

        {/* Search Controls */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-slate-200">
          <label className="block text-xs font-medium text-slate-700">
            Career Search Profile
            <select
              value={selectedSearchProfileId}
              disabled={aiDiscovering}
              onChange={(e) => setSelectedSearchProfileId(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="default">Default Career Preferences</option>
              {enabledSearchProfiles.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {sp.name} ({sp.priority} priority)
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs font-medium text-slate-700">
            Target Leads Per Search
            <select
              value={maxLeads}
              disabled={aiDiscovering}
              onChange={(e) => setMaxLeads(Number(e.target.value))}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white font-mono tabular-nums"
            >
              <option value={5}>5 leads</option>
              <option value={8}>8 leads</option>
              <option value={12}>12 leads</option>
              <option value={16}>16 leads</option>
            </select>
          </label>

          <label className="block text-xs font-medium text-slate-700">
            Qualification Match Threshold
            <select
              value={minThreshold}
              disabled={aiDiscovering}
              onChange={(e) => setMinThreshold(Number(e.target.value))}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white font-mono tabular-nums"
            >
              <option value={50}>50%+ (Broader stretch roles)</option>
              <option value={60}>60%+ (Balanced)</option>
              <option value={75}>75%+ (Strict alignment)</option>
            </select>
          </label>
        </div>

        {aiDiscovering && (
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-xs text-slate-700 flex items-center gap-2.5">
            <RefreshCw className="w-4 h-4 text-blue-600 animate-spin shrink-0" />
            <span>{aiStageText || 'Searching live employer postings...'}</span>
          </div>
        )}

        {errorMsg && (
          <div className="text-xs text-red-900 bg-red-50 border border-red-200 rounded-lg px-3 py-2.5">
            {errorMsg}
          </div>
        )}
        {noticeMsg && (
          <div className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2.5">
            {noticeMsg}
          </div>
        )}

        {/* Latest Run Breakdown */}
        {lastOutcome && (
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                Run completed using <strong className="text-slate-700">{lastOutcome.modelUsed}</strong>
              </span>
              <span className="font-mono tabular-nums">
                Sources: {lastOutcome.sourcesUsed.join(', ')}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-xs text-slate-500">Discovered</div>
                <div className="font-mono tabular-nums text-lg font-bold text-slate-900">
                  {lastOutcome.discoveredCount}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-xs text-slate-500">Qualified</div>
                <div className="font-mono tabular-nums text-lg font-bold text-emerald-700">
                  {lastOutcome.qualifiedCount}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-xs text-slate-500">Review Req.</div>
                <div className="font-mono tabular-nums text-lg font-bold text-blue-700">
                  {lastOutcome.reviewRequiredCount}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-xs text-slate-500">Duplicates</div>
                <div className="font-mono tabular-nums text-lg font-bold text-slate-700">
                  {lastOutcome.duplicateExcludedCount}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-xs text-slate-500">Conflicts</div>
                <div className="font-mono tabular-nums text-lg font-bold text-amber-700">
                  {lastOutcome.restrictionExcludedCount}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-xs text-slate-500">Expired</div>
                <div className="font-mono tabular-nums text-lg font-bold text-red-700">
                  {lastOutcome.expiredCount}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-xs text-slate-500">Source Warn</div>
                <div className="font-mono tabular-nums text-lg font-bold text-slate-600">
                  {lastOutcome.sourceFailureCount}
                </div>
              </div>
            </div>

            {lastOutcome.queriesExecuted.length > 0 && (
              <div className="text-xs text-slate-500">
                <span className="font-medium text-slate-700">Queries executed:</span>{' '}
                {lastOutcome.queriesExecuted.join(' · ')}
              </div>
            )}

            {lastOutcome.leads.length > 0 && (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {lastOutcome.leads.map((lead, i) => (
                  <div key={`${lead.job.applicationUrl}-${i}`} className="p-4 bg-white space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-sm font-semibold text-slate-900">
                            {lead.job.title}
                          </span>
                          <span className="font-mono tabular-nums text-xs font-semibold text-blue-700">
                            {lead.qualification.score}% match
                          </span>
                          <span
                            className={`text-xs font-medium ${
                              lead.bucket === 'qualified'
                                ? 'text-emerald-700'
                                : lead.bucket === 'restriction_conflict'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {lead.bucket === 'qualified'
                              ? '· Confirmed Fit'
                              : lead.bucket === 'restriction_conflict'
                                ? '· Mandatory Conflict'
                                : '· Potential Fit (Review)'}
                          </span>
                          {lead.job.isRepost && (
                            <span className="text-xs font-semibold text-amber-700">
                              · Repost Detected
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {lead.job.employer} · {lead.job.location} · {lead.job.workArrangement} ·{' '}
                          {lead.job.salaryDisclosed
                            ? `${lead.job.salaryCurrency || 'USD'} ${(lead.job.salaryMin || 0).toLocaleString()}–${(lead.job.salaryMax || 0).toLocaleString()}`
                            : 'Compensation not disclosed'}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 text-xs">
                        <span className="text-emerald-700 font-medium">
                          {savedLeadKeys[lead.job.applicationUrl] ? 'Saved to Tracker' : 'Saved'}
                        </span>
                        {lead.job.applicationUrl && (
                          <a
                            href={lead.job.applicationUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 font-medium"
                          >
                            <span>Apply Link</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                    {lead.qualification.reasons.length > 0 && (
                      <p className="text-xs text-slate-600">{lead.qualification.reasons[0]}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Scheduled Daily Discovery Configuration */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowSchedulePanel((v) => !v)}
          className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-slate-50 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <CalendarClock className="w-4 h-4 text-blue-600 shrink-0" />
            <div className="min-w-0">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Daily Automated Discovery Schedule
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {schedDraft?.enabled
                  ? `Active (${schedDraft.frequency} at ${schedDraft.preferredTime} ${schedDraft.timeZone}) · Last status: ${schedDraft.lastRunStatus || 'Ready'}`
                  : 'Configure daily search profiles, match thresholds, and run scheduled discovery across active profiles.'}
              </p>
            </div>
          </div>
          {showSchedulePanel ? (
            <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
          )}
        </button>

        {showSchedulePanel && schedDraft && (
          <form
            onSubmit={(e) => void handleSaveSchedule(e)}
            className="p-6 pt-4 border-t border-slate-200 space-y-5 text-xs"
          >
            {!schedDraft.schedulerProvisioned && (
              <div className="bg-amber-50 border border-amber-200 text-amber-950 rounded-lg px-3.5 py-2.5">
                <span className="font-semibold">Cloud Scheduler status: </span>
                Your schedule preferences are saved in Firestore and can be executed immediately using &ldquo;Run Scheduled Discovery Now&rdquo;. Unattended daily background execution requires provisioning Google Cloud Scheduler against <code className="font-mono">/api/discovery/scheduled-run</code>.
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4">
              <label className="inline-flex items-center gap-2 font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={schedDraft.enabled}
                  disabled={isDemoMode || !isSignedIn}
                  onChange={(e) => setSchedDraft({ ...schedDraft, enabled: e.target.checked })}
                  className="rounded border-slate-300"
                />
                <span>Enable Scheduled Job Discovery</span>
              </label>

              <label className="inline-flex items-center gap-2 font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={schedDraft.notificationsEnabled}
                  disabled={isDemoMode || !isSignedIn}
                  onChange={(e) =>
                    setSchedDraft({ ...schedDraft, notificationsEnabled: e.target.checked })
                  }
                  className="rounded border-slate-300"
                />
                <span>Log daily briefing digest notifications</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <label className="block font-medium text-slate-700">
                Frequency
                <select
                  value={schedDraft.frequency}
                  disabled={isDemoMode || !isSignedIn}
                  onChange={(e) =>
                    setSchedDraft({
                      ...schedDraft,
                      frequency: e.target.value as DiscoverySchedule['frequency'],
                    })
                  }
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="daily">Daily</option>
                  <option value="weekdays">Weekdays only</option>
                  <option value="weekly">Weekly</option>
                </select>
              </label>

              <label className="block font-medium text-slate-700">
                Preferred Run Time
                <input
                  type="time"
                  value={schedDraft.preferredTime}
                  disabled={isDemoMode || !isSignedIn}
                  onChange={(e) =>
                    setSchedDraft({ ...schedDraft, preferredTime: e.target.value })
                  }
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </label>

              <label className="block font-medium text-slate-700">
                Max Leads Per Profile
                <select
                  value={schedDraft.maxLeadsPerSearch}
                  disabled={isDemoMode || !isSignedIn}
                  onChange={(e) =>
                    setSchedDraft({
                      ...schedDraft,
                      maxLeadsPerSearch: Number(e.target.value),
                    })
                  }
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white font-mono tabular-nums"
                >
                  <option value={5}>5 leads</option>
                  <option value={8}>8 leads</option>
                  <option value={12}>12 leads</option>
                </select>
              </label>

              <label className="block font-medium text-slate-700">
                Min Match Threshold (%)
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={schedDraft.minQualificationThreshold}
                  disabled={isDemoMode || !isSignedIn}
                  onChange={(e) =>
                    setSchedDraft({
                      ...schedDraft,
                      minQualificationThreshold: Number(e.target.value) || 0,
                    })
                  }
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </label>
            </div>

            {enabledSearchProfiles.length > 0 && (
              <div className="space-y-2">
                <div className="font-medium text-slate-700">
                  Search Profiles Included (leave unchecked to include all enabled profiles + default)
                </div>
                <div className="flex flex-wrap gap-4">
                  <label className="inline-flex items-center gap-2 text-slate-700">
                    <input
                      type="checkbox"
                      checked={schedDraft.activeSearchProfileIds.includes('default')}
                      disabled={isDemoMode || !isSignedIn}
                      onChange={() => toggleScheduleProfileId('default')}
                      className="rounded border-slate-300"
                    />
                    <span>Default Career Preferences</span>
                  </label>
                  {enabledSearchProfiles.map((sp) => (
                    <label key={sp.id} className="inline-flex items-center gap-2 text-slate-700">
                      <input
                        type="checkbox"
                        checked={schedDraft.activeSearchProfileIds.includes(sp.id)}
                        disabled={isDemoMode || !isSignedIn}
                        onChange={() => toggleScheduleProfileId(sp.id)}
                        className="rounded border-slate-300"
                      />
                      <span>{sp.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
              <div className="text-slate-500 font-mono">
                {schedDraft.lastRunAt
                  ? `Last executed: ${schedDraft.lastRunAt.slice(0, 16).replace('T', ' ')}`
                  : 'Never executed'}
                {schedDraft.nextRunAt && schedDraft.enabled
                  ? ` · Next planned: ${schedDraft.nextRunAt.slice(0, 16).replace('T', ' ')}`
                  : ''}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={runningScheduledNow || isDemoMode || !isSignedIn}
                  onClick={() => void handleRunScheduleNow()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${runningScheduledNow ? 'animate-spin' : ''}`} />
                  <span>{runningScheduledNow ? 'Running Profiles...' : 'Run Scheduled Discovery Now'}</span>
                </button>
                <button
                  type="submit"
                  disabled={savingSched || isDemoMode || !isSignedIn}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
                >
                  {savingSched ? 'Saving...' : 'Save Schedule'}
                </button>
              </div>
            </div>
          </form>
        )}
      </section>

      {/* Recent Discovery Runs Log */}
      {discoveryRuns.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Recent Discovery Runs ({discoveryRuns.length})
          </h3>
          <div className="divide-y divide-slate-200 text-xs">
            {discoveryRuns.slice(0, 5).map((run) => (
              <div key={run.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-medium text-slate-900">
                    {run.searchProfileName || 'Default Career Preferences'}
                  </span>
                  <span className="mx-1.5 text-slate-300">·</span>
                  <span className="text-slate-500 capitalize">{run.trigger.replace('_', ' ')}</span>
                </div>
                <div className="font-mono tabular-nums text-slate-600">
                  {run.discoveredCount} found · {run.qualifiedCount} qualified ·{' '}
                  {run.duplicateExcludedCount} duplicates · {run.createdAt.slice(0, 10)}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Secondary Manual Import & Public Job Board Connectors */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowManualTools((v) => !v)}
          className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-slate-50 transition-colors"
        >
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Secondary Manual Import &amp; Direct Board Feeds
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Import a specific employer URL, paste job description text, or query Greenhouse / Lever boards directly.
            </p>
          </div>
          {showManualTools ? (
            <ChevronUp className="w-4 h-4 text-slate-500" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500" />
          )}
        </button>

        {showManualTools && (
          <div className="p-6 pt-2 border-t border-slate-200 space-y-5">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setMode('url')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  mode === 'url'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Manual Entry by URL
              </button>
              <button
                type="button"
                onClick={() => setMode('paste')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  mode === 'paste'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Paste Job Text
              </button>
              <button
                type="button"
                onClick={() => setMode('connector')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  mode === 'connector'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Greenhouse / Lever API
              </button>
            </div>

            {mode === 'url' && (
              <form onSubmit={(e) => void handleImportUrl(e)} className="space-y-3">
                <label className="block text-xs font-medium text-slate-700">
                  Employer Posting URL
                  <div className="mt-1.5 flex flex-col sm:flex-row gap-2">
                    <input
                      type="url"
                      required
                      placeholder="https://company.com/careers/role-123"
                      value={jobUrl}
                      onChange={(e) => setJobUrl(e.target.value)}
                      className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                    <button
                      type="submit"
                      disabled={loading}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Globe className="w-4 h-4" />
                      <span>{loading ? 'Fetching & parsing...' : 'Import & Parse URL'}</span>
                    </button>
                  </div>
                </label>
              </form>
            )}

            {mode === 'paste' && (
              <form onSubmit={(e) => void handleParseText(e)} className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <input
                    type="text"
                    placeholder="Employer name (optional)"
                    value={pasteEmployer}
                    onChange={(e) => setPasteEmployer(e.target.value)}
                    className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                  <input
                    type="text"
                    placeholder="Job title (optional)"
                    value={pasteTitle}
                    onChange={(e) => setPasteTitle(e.target.value)}
                    className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                  <input
                    type="url"
                    placeholder="Original application URL"
                    value={pasteUrl}
                    onChange={(e) => setPasteUrl(e.target.value)}
                    className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <textarea
                  rows={5}
                  required
                  placeholder="Paste the full job posting description here. AI extracts only factual requirements and disclosed compensation."
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>{loading ? 'Parsing...' : 'Extract Structured Job Record'}</span>
                </button>
              </form>
            )}

            {mode === 'connector' && (
              <form onSubmit={(e) => void handleQueryConnector(e)} className="space-y-3">
                <p className="text-xs text-slate-500">
                  Connect to public read-only Greenhouse or Lever employer career boards using the company board slug (for example: <code className="font-mono">anthropic</code>, <code className="font-mono">figma</code>, or <code className="font-mono">stripe</code>).
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={connectorId}
                    onChange={(e) => setConnectorId(e.target.value as 'greenhouse' | 'lever')}
                    className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="greenhouse">Greenhouse Public API</option>
                    <option value="lever">Lever Public API</option>
                  </select>
                  <input
                    type="text"
                    required
                    placeholder="Employer board slug (e.g. figma)"
                    value={boardSlug}
                    onChange={(e) => setBoardSlug(e.target.value)}
                    className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Search className="w-4 h-4" />
                    <span>{loading ? 'Querying board...' : 'Fetch Live Postings'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </section>

      {/* Preview Manual / Connector Extracted Results */}
      {previewItems.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          <div className="px-6 py-4">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Manual Import Preview ({previewItems.length})
            </h3>
          </div>
          {previewItems.map((item, idx) => (
            <div key={`${item.job.employer}-${item.job.title}-${idx}`} className="p-6 space-y-3">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-display text-base font-semibold text-slate-900">
                      {item.job.title}
                    </h4>
                    {item.isDuplicate && (
                      <span className="text-xs font-semibold text-amber-700">
                        · Possible Duplicate
                      </span>
                    )}
                    {item.job.isExpired && (
                      <span className="text-xs font-semibold text-red-700">· Expired Notice</span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500">
                    {item.job.employer} · {item.job.location} · {item.job.workArrangement} ·{' '}
                    {item.job.salaryDisclosed
                      ? `${item.job.salaryCurrency || 'USD'} ${(item.job.salaryMin || 0).toLocaleString()}–${(item.job.salaryMax || 0).toLocaleString()}`
                      : 'Compensation not disclosed'}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleAddPreviewItem(item, false)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 whitespace-nowrap shrink-0"
                  >
                    Save only
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleAddPreviewItem(item, true)}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 whitespace-nowrap shrink-0"
                  >
                    Save &amp; Run AI Match
                  </button>
                </div>
              </div>
              <p className="text-xs text-slate-600 line-clamp-3">{item.job.description}</p>
            </div>
          ))}
        </section>
      )}

      {/* Existing Discovered Catalog & Verification Status */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Persistent Job Lead Database ({existingJobs.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Includes discovery timestamps, consolidated sources, duplicate/repost flags, and live posting verification.
            </p>
          </div>
        </div>

        {existingJobs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No discovered jobs stored yet. Click &ldquo;Find New Opportunities&rdquo; above or import a posting URL.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/60">
                  <th className="py-3 px-6">Role &amp; Employer</th>
                  <th className="py-3 px-4">Sources</th>
                  <th className="py-3 px-4">Discovered / Verified</th>
                  <th className="py-3 px-4">Availability</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {existingJobs.map((job) => (
                  <tr key={job.id} className="hover:bg-slate-50">
                    <td className="py-3 px-6">
                      <div className="text-sm font-medium text-slate-900">{job.title}</div>
                      <div className="text-slate-500">
                        {job.employer} · {job.location} · {job.workArrangement}
                        {job.qualificationAnalysis ? ` · ${job.qualificationAnalysis.score}% match` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      <div>{job.originalSource}</div>
                      {job.additionalSources && job.additionalSources.length > 0 && (
                        <div className="text-slate-400">
                          +{job.additionalSources.length}: {job.additionalSources.join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                      <div>Disc: {job.dateDiscovered.slice(0, 10)}</div>
                      <div>Ver: {job.dateLastVerified.slice(0, 10)}</div>
                    </td>
                    <td className="py-3 px-4">
                      {job.isExpired || job.postingStatus === 'Expired' || job.postingStatus === 'Closed' ? (
                        <span className="font-semibold text-red-700">
                          {job.postingStatus || 'Expired / Closed'}
                        </span>
                      ) : job.isDuplicate ? (
                        <span className="font-semibold text-amber-700">Duplicate</span>
                      ) : job.postingStatus === 'Unverified' ? (
                        <span className="font-medium text-amber-700">Unverified</span>
                      ) : (
                        <span className="text-emerald-700 font-medium">
                          {job.postingStatus || 'Active'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-6 text-right space-x-3 whitespace-nowrap">
                      {job.applicationUrl && (
                        <a
                          href={job.applicationUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 font-medium"
                        >
                          <span>Link</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {!isDemoMode && isSignedIn && job.applicationUrl && (
                        <button
                          type="button"
                          disabled={verifyingId === job.id}
                          onClick={async () => {
                            setVerifyingId(job.id);
                            try {
                              await onVerifyExistingJob(job);
                            } finally {
                              setVerifyingId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-medium"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${verifyingId === job.id ? 'animate-spin' : ''}`}
                          />
                          <span>Verify link</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
