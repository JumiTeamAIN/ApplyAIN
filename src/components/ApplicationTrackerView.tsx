import React, { useEffect, useState } from 'react';
import { Archive, ExternalLink, RefreshCw, Search, Trash2 } from 'lucide-react';
import {
  ALL_JOB_STATUSES,
  type CandidateProfile,
  type JobActivity,
  type JobRecord,
  type JobStatus,
  type QualificationAnalysis,
} from '../types/applyain';

interface ApplicationTrackerViewProps {
  jobs: JobRecord[];
  profile: CandidateProfile;
  isDemoMode: boolean;
  isSignedIn: boolean;
  onUpdateStatus: (
    job: JobRecord,
    toStatus: JobStatus,
    appliedAt: string,
    resumeVersionUsed: string,
    notes: string,
    extra?: {
      recruiterName?: string;
      recruiterEmail?: string;
      hiringManager?: string;
      archived?: boolean;
    },
  ) => Promise<void>;
  onRunQualification: (job: JobRecord) => Promise<QualificationAnalysis>;
  onSaveOverride: (
    job: JobRecord,
    overrideScore: number | null,
    overrideNote: string,
  ) => Promise<void>;
  onDeleteJob: (jobId: string) => Promise<void>;
  loadJobActivities: (jobId: string) => Promise<JobActivity[]>;
}

function getSafeExternalUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export const ApplicationTrackerView: React.FC<ApplicationTrackerViewProps> = ({
  jobs,
  profile,
  isDemoMode,
  isSignedIn,
  onUpdateStatus,
  onRunQualification,
  onSaveOverride,
  onDeleteJob,
  loadJobActivities,
}) => {
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [showArchived, setShowArchived] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedJobId, setSelectedJobId] = useState<string | null>(jobs[0]?.id ?? null);

  const [draftStatus, setDraftStatus] = useState<JobStatus>('New');
  const [draftAppliedAt, setDraftAppliedAt] = useState('');
  const [draftResumeVersion, setDraftResumeVersion] = useState('');
  const [draftRecruiterName, setDraftRecruiterName] = useState('');
  const [draftRecruiterEmail, setDraftRecruiterEmail] = useState('');
  const [draftHiringManager, setDraftHiringManager] = useState('');
  const [draftArchived, setDraftArchived] = useState(false);
  const [draftNotes, setDraftNotes] = useState('');
  const [overrideScoreInput, setOverrideScoreInput] = useState('');
  const [overrideNoteInput, setOverrideNoteInput] = useState('');

  const [activities, setActivities] = useState<JobActivity[]>([]);
  const [loadingActivities, setLoadingActivities] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const filteredJobs = jobs.filter((job) => {
    if (!showArchived && job.archived) return false;
    if (statusFilter !== 'ALL' && job.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        job.title.toLowerCase().includes(q) ||
        job.employer.toLowerCase().includes(q) ||
        job.location.toLowerCase().includes(q) ||
        (job.searchProfileName || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const selectedJob =
    jobs.find((j) => j.id === selectedJobId) || filteredJobs[0] || null;

  useEffect(() => {
    if (!selectedJob) {
      setActivities([]);
      return;
    }
    setDraftStatus(selectedJob.status);
    setDraftAppliedAt(selectedJob.appliedAt ? selectedJob.appliedAt.slice(0, 10) : '');
    setDraftResumeVersion(
      selectedJob.resumeVersionUsed ||
        selectedJob.qualificationAnalysis?.recommendedResumeVersion ||
        profile.resumeVersions[0]?.label ||
        'Primary Verified Resume',
    );
    setDraftRecruiterName(selectedJob.recruiterName || '');
    setDraftRecruiterEmail(selectedJob.recruiterEmail || '');
    setDraftHiringManager(selectedJob.hiringManager || '');
    setDraftArchived(Boolean(selectedJob.archived));
    setDraftNotes(selectedJob.notes || '');
    setOverrideScoreInput(
      selectedJob.qualificationAnalysis?.manualOverrideScore !== null &&
        selectedJob.qualificationAnalysis?.manualOverrideScore !== undefined
        ? String(selectedJob.qualificationAnalysis.manualOverrideScore)
        : '',
    );
    setOverrideNoteInput(selectedJob.qualificationAnalysis?.manualOverrideNote || '');
    setFeedback('');
    setErrorMsg('');

    setLoadingActivities(true);
    loadJobActivities(selectedJob.id)
      .then((list) => setActivities(list))
      .catch(() => setActivities([]))
      .finally(() => setLoadingActivities(false));
  }, [selectedJob?.id, profile.resumeVersions]);

  const handleSaveTrackerChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedJob) return;
    setSaving(true);
    setFeedback('');
    setErrorMsg('');
    try {
      const appliedIso = draftAppliedAt
        ? new Date(`${draftAppliedAt}T12:00:00Z`).toISOString()
        : '';
      await onUpdateStatus(
        selectedJob,
        draftStatus,
        appliedIso,
        draftResumeVersion,
        draftNotes,
        {
          recruiterName: draftRecruiterName,
          recruiterEmail: draftRecruiterEmail,
          hiringManager: draftHiringManager,
          archived: draftArchived,
        },
      );
      const refreshed = await loadJobActivities(selectedJob.id);
      setActivities(refreshed);
      setFeedback('Application tracking details updated.');
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Failed to update job.');
    } finally {
      setSaving(false);
    }
  };

  const handleRunQualificationClick = async () => {
    if (!selectedJob) return;
    setEvaluating(true);
    setErrorMsg('');
    setFeedback('');
    try {
      await onRunQualification(selectedJob);
      setFeedback('Qualification evaluation refreshed using your profile and preferences.');
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Qualification check failed.');
    } finally {
      setEvaluating(false);
    }
  };

  const handleSaveOverrideClick = async () => {
    if (!selectedJob || !selectedJob.qualificationAnalysis) return;
    setSaving(true);
    setErrorMsg('');
    setFeedback('');
    try {
      const parsed =
        overrideScoreInput.trim() === ''
          ? null
          : Math.max(0, Math.min(100, Math.round(Number(overrideScoreInput))));
      await onSaveOverride(selectedJob, parsed, overrideNoteInput.trim());
      setFeedback(
        'Manual compatibility override saved without altering your verified profile credentials.',
      );
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Failed to save override.');
    } finally {
      setSaving(false);
    }
  };

  const safeAppUrl = selectedJob ? getSafeExternalUrl(selectedJob.applicationUrl) : null;
  const qa = selectedJob?.qualificationAnalysis;

  const eligibilityLabel = (status?: QualificationAnalysis['eligibilityStatus'], eligible?: boolean) => {
    if (status === 'conflict' || eligible === false) {
      return { text: 'Mandatory restriction conflict', cls: 'text-red-700' };
    }
    if (status === 'potential') {
      return { text: 'Potential fit — verify concerns', cls: 'text-amber-700' };
    }
    return { text: 'Meets mandatory restrictions', cls: 'text-emerald-700' };
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Application Tracker &amp; AI Qualification
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Track application stages independently from posting availability, inspect nuanced qualification evidence, and maintain recruiter contact history.
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Filter by role, employer, location, or search profile..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
        >
          <option value="ALL">All Statuses ({jobs.length})</option>
          {ALL_JOB_STATUSES.map((st) => (
            <option key={st} value={st}>
              {st} ({jobs.filter((j) => j.status === st).length})
            </option>
          ))}
        </select>
        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 px-2 whitespace-nowrap cursor-pointer">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />
          <span>Show archived</span>
        </label>
      </div>

      {/* Split Workspace: Job List + Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left List */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
          {filteredJobs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No matching job records found.
            </div>
          ) : (
            filteredJobs.map((job) => {
              const active = selectedJob?.id === job.id;
              const score =
                job.qualificationAnalysis?.manualOverrideScore ??
                job.qualificationAnalysis?.score;
              const conflict =
                job.qualificationAnalysis && !job.qualificationAnalysis.eligible;
              return (
                <button
                  key={job.id}
                  type="button"
                  onClick={() => setSelectedJobId(job.id)}
                  className={`w-full text-left p-4 transition-colors ${
                    active ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-medium text-sm text-slate-900">
                      {job.title}
                      {job.archived ? ' (Archived)' : ''}
                    </div>
                    {score !== undefined && (
                      <span
                        className={`font-mono tabular-nums text-xs font-semibold shrink-0 ${
                          conflict ? 'text-red-700' : 'text-slate-900'
                        }`}
                      >
                        {score}%
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {job.employer} · {job.workArrangement}
                    {job.searchProfileName ? ` · ${job.searchProfileName}` : ''}
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      {job.status}
                      {job.postingStatus && job.postingStatus !== 'Active'
                        ? ` · Posting: ${job.postingStatus}`
                        : ''}
                    </span>
                    {job.appliedAt && (
                      <span className="font-mono tabular-nums text-slate-400">
                        Applied {job.appliedAt.slice(0, 10)}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right Detail Panel */}
        <div className="lg:col-span-7 space-y-6">
          {!selectedJob ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Select a job opportunity on the left to inspect its qualification report and timeline.
            </div>
          ) : (
            <>
              {/* Overview & External Application Link */}
              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div>
                    <h3 className="font-display text-lg font-bold text-slate-900">
                      {selectedJob.title}
                    </h3>
                    <div className="text-xs text-slate-600 mt-1">
                      {selectedJob.employer} · {selectedJob.location} · {selectedJob.workArrangement}
                      {selectedJob.requisitionId ? ` · Req ${selectedJob.requisitionId}` : ''}
                    </div>
                    <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                      {selectedJob.salaryDisclosed && (selectedJob.salaryMin || selectedJob.salaryMax)
                        ? `Disclosed Comp: ${selectedJob.salaryCurrency || 'USD'} ${(selectedJob.salaryMin || 0).toLocaleString()}–${(selectedJob.salaryMax || 0).toLocaleString()}`
                        : 'Compensation: Not disclosed by employer'}
                      {' · Posting Availability: '}
                      <span className="font-semibold text-slate-700">
                        {selectedJob.postingStatus || (selectedJob.isExpired ? 'Expired' : 'Active')}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {safeAppUrl && (
                      <a
                        href={safeAppUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
                      >
                        <span>Open Application Link</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    {!isDemoMode && isSignedIn && (
                      <button
                        type="button"
                        onClick={() => void onDeleteJob(selectedJob.id)}
                        className="p-2 text-slate-400 hover:text-red-600 border border-slate-200 rounded-lg"
                        title="Remove job from tracker"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {feedback && (
                  <div className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                    {feedback}
                  </div>
                )}
                {errorMsg && (
                  <div className="text-xs text-red-900 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {errorMsg}
                  </div>
                )}

                {/* Manual Status, Recruiter & Notes Form */}
                <form
                  onSubmit={(e) => void handleSaveTrackerChanges(e)}
                  className="pt-4 border-t border-slate-200 space-y-4"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="block text-xs font-medium text-slate-700">
                      Application Status
                      <select
                        value={draftStatus}
                        disabled={isDemoMode || !isSignedIn}
                        onChange={(e) => setDraftStatus(e.target.value as JobStatus)}
                        className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
                      >
                        {ALL_JOB_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Date Applied
                      <input
                        type="date"
                        disabled={isDemoMode || !isSignedIn}
                        value={draftAppliedAt}
                        onChange={(e) => setDraftAppliedAt(e.target.value)}
                        className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg disabled:bg-slate-50"
                      />
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Resume Version Used
                      <select
                        value={draftResumeVersion}
                        disabled={isDemoMode || !isSignedIn}
                        onChange={(e) => setDraftResumeVersion(e.target.value)}
                        className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
                      >
                        {profile.resumeVersions.map((rv) => (
                          <option key={rv.id} value={rv.label}>
                            {rv.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="block text-xs font-medium text-slate-700">
                      Recruiter Name
                      <input
                        type="text"
                        disabled={isDemoMode || !isSignedIn}
                        value={draftRecruiterName}
                        onChange={(e) => setDraftRecruiterName(e.target.value)}
                        placeholder="e.g. Jordan Lee"
                        className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
                      />
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Recruiter Email
                      <input
                        type="email"
                        disabled={isDemoMode || !isSignedIn}
                        value={draftRecruiterEmail}
                        onChange={(e) => setDraftRecruiterEmail(e.target.value)}
                        placeholder="recruiter@company.com"
                        className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
                      />
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Hiring Manager
                      <input
                        type="text"
                        disabled={isDemoMode || !isSignedIn}
                        value={draftHiringManager}
                        onChange={(e) => setDraftHiringManager(e.target.value)}
                        placeholder="VP / Director name"
                        className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
                      />
                    </label>
                  </div>

                  <label className="block text-xs font-medium text-slate-700">
                    Application Notes
                    <textarea
                      rows={2}
                      disabled={isDemoMode || !isSignedIn}
                      value={draftNotes}
                      onChange={(e) => setDraftNotes(e.target.value)}
                      placeholder="Interview prep notes, compensation discussion, or documented feedback..."
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
                    />
                  </label>

                  {!isDemoMode && isSignedIn && (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draftArchived}
                          onChange={(e) => setDraftArchived(e.target.checked)}
                        />
                        <Archive className="w-3.5 h-3.5 text-slate-500" />
                        <span>Archive record</span>
                      </label>

                      <button
                        type="submit"
                        disabled={saving}
                        className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                      >
                        {saving ? 'Updating...' : 'Save Application Record'}
                      </button>
                    </div>
                  )}
                </form>
              </section>

              {/* AI Qualification Engine Analysis */}
              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="font-display text-base font-semibold text-slate-900">
                      AI Qualification Report
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Evaluated against your verified profile with mandatory restrictions enforced first.
                    </p>
                  </div>
                  {!isDemoMode && isSignedIn && (
                    <button
                      type="button"
                      disabled={evaluating}
                      onClick={() => void handleRunQualificationClick()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${evaluating ? 'animate-spin' : ''}`}
                      />
                      <span>{evaluating ? 'Evaluating...' : 'Evaluate with AI'}</span>
                    </button>
                  )}
                </div>

                {!qa ? (
                  <div className="text-xs text-slate-500 py-4 border-t border-slate-200">
                    This posting has not been evaluated yet. Click &ldquo;Evaluate with AI&rdquo; to compute qualification fit, mandatory restriction conflicts, and nuanced education analysis.
                  </div>
                ) : (
                  <div className="space-y-5 pt-3 border-t border-slate-200">
                    <div className="flex flex-wrap items-baseline justify-between gap-4">
                      <div>
                        <span className="text-xs text-slate-500">Estimated Match Score</span>
                        <div className="flex items-baseline gap-3 mt-0.5">
                          <span className="font-mono tabular-nums text-3xl font-bold text-slate-900">
                            {qa.manualOverrideScore ?? qa.score}%
                          </span>
                          {qa.manualOverrideScore !== null && (
                            <span className="text-xs text-blue-700 font-medium">
                              Manual override (AI baseline: {qa.score}%)
                            </span>
                          )}
                          <span
                            className={`text-xs font-semibold ${
                              eligibilityLabel(qa.eligibilityStatus, qa.eligible).cls
                            }`}
                          >
                            {eligibilityLabel(qa.eligibilityStatus, qa.eligible).text}
                          </span>
                        </div>
                      </div>
                      <div className="text-xs text-slate-600">
                        Recommended resume:{' '}
                        <span className="font-semibold text-slate-900">
                          {qa.recommendedResumeVersion}
                        </span>
                      </div>
                    </div>

                    {qa.mandatoryConflicts.length > 0 && (
                      <div className="bg-red-50 border border-red-200 rounded-lg p-3.5 space-y-1">
                        <div className="text-xs font-semibold text-red-900">
                          Mandatory Requirement Conflicts (Applied Before Compatibility Scoring)
                        </div>
                        <ul className="list-disc pl-4 text-xs text-red-800 space-y-1">
                          {qa.mandatoryConflicts.map((c, idx) => (
                            <li key={idx}>{c}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {qa.potentialConcerns && qa.potentialConcerns.length > 0 && (
                      <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 space-y-1">
                        <div className="text-xs font-semibold text-amber-900">
                          Potential Concerns to Review Manually
                        </div>
                        <ul className="list-disc pl-4 text-xs text-amber-800 space-y-1">
                          {qa.potentialConcerns.map((c, idx) => (
                            <li key={idx}>{c}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {qa.reasons.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-xs font-semibold text-slate-700">Score Rationale</div>
                        <ul className="list-disc pl-4 text-xs text-slate-600 space-y-1">
                          {qa.reasons.map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {qa.evidenceQuotes && qa.evidenceQuotes.length > 0 && (
                      <div className="space-y-1.5 bg-slate-50 border border-slate-200 rounded-lg p-3">
                        <div className="text-xs font-semibold text-slate-700">
                          Posting Evidence Quotes
                        </div>
                        <ul className="list-disc pl-4 text-xs text-slate-600 space-y-1">
                          {qa.evidenceQuotes.map((q, i) => (
                            <li key={i}>&ldquo;{q}&rdquo;</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-200 text-xs">
                      <div>
                        <div className="font-semibold text-slate-800 mb-1">Matching Skills</div>
                        <div className="text-slate-600 leading-relaxed">
                          {qa.matchingSkills.length > 0 ? qa.matchingSkills.join(' · ') : 'None flagged'}
                        </div>
                      </div>
                      <div>
                        <div className="font-semibold text-slate-800 mb-1">
                          Transferable Experience
                        </div>
                        <div className="text-slate-600 leading-relaxed">
                          {qa.transferableExperience.length > 0
                            ? qa.transferableExperience.join(' · ')
                            : 'None flagged'}
                        </div>
                      </div>
                      <div>
                        <div className="font-semibold text-slate-800 mb-1">
                          Missing Qualifications
                        </div>
                        <div className="text-red-700 leading-relaxed">
                          {qa.missingQualifications.length > 0
                            ? qa.missingQualifications.join(' · ')
                            : 'No major gaps detected'}
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-200 text-xs space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-800">
                          Education Requirement Analysis
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="font-medium text-slate-700 capitalize">
                          {qa.educationAnalysis.category.replace('_', ' ')}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span
                          className={
                            qa.educationAnalysis.candidateMeets
                              ? 'text-emerald-700 font-semibold'
                              : 'text-amber-700 font-semibold'
                          }
                        >
                          {qa.educationAnalysis.candidateMeets
                            ? 'Satisfied by verified profile'
                            : 'Gap or review needed'}
                        </span>
                      </div>
                      <p className="text-slate-600">{qa.educationAnalysis.requirementSummary}</p>
                      <p className="text-slate-500">{qa.educationAnalysis.rationale}</p>
                    </div>

                    {qa.alternativeCareers.length > 0 && (
                      <div className="pt-3 border-t border-slate-200 text-xs space-y-2">
                        <div className="font-semibold text-slate-800">
                          Suggested Alternative Career Opportunities
                        </div>
                        <div className="space-y-1.5">
                          {qa.alternativeCareers.map((alt, i) => (
                            <div key={i} className="text-slate-600">
                              <span className="font-semibold text-slate-900">{alt.roleTitle}:</span>{' '}
                              {alt.fitReason}{' '}
                              {alt.bridgeSkills.length > 0 && (
                                <span className="text-slate-500">
                                  ({alt.bridgeSkills.join(' · ')})
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {!isDemoMode && isSignedIn && (
                      <div className="pt-3 border-t border-slate-200 space-y-2">
                        <div className="text-xs font-semibold text-slate-800">
                          Manual Compatibility Override (Preserves Actual Qualifications)
                        </div>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            placeholder="Override % (blank to clear)"
                            value={overrideScoreInput}
                            onChange={(e) => setOverrideScoreInput(e.target.value)}
                            className="w-44 px-3 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                          />
                          <input
                            type="text"
                            placeholder="Reason for manual override..."
                            value={overrideNoteInput}
                            onChange={(e) => setOverrideNoteInput(e.target.value)}
                            className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                          />
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleSaveOverrideClick()}
                            className="px-3 py-1.5 text-xs font-medium text-slate-900 bg-slate-100 rounded-lg hover:bg-slate-200 whitespace-nowrap shrink-0"
                          >
                            Apply override
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* Chronological Activity History */}
              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                <h4 className="font-display text-base font-semibold text-slate-900">
                  Chronological Activity History
                </h4>
                {loadingActivities ? (
                  <p className="text-xs text-slate-500">Loading activity history...</p>
                ) : activities.length === 0 ? (
                  <p className="text-xs text-slate-500">No activity recorded for this role yet.</p>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {activities.map((act) => (
                      <div key={act.id} className="py-2.5 flex items-start justify-between gap-4 text-xs">
                        <div className="space-y-0.5">
                          <div className="text-slate-900 font-medium">{act.summary}</div>
                          <div className="text-slate-500">
                            Actor: {act.actor.replace('_', ' ')}
                            {act.fromStatus && act.toStatus
                              ? ` · ${act.fromStatus} → ${act.toStatus}`
                              : ''}
                            {act.reversed ? ' · Reversed by user' : ''}
                          </div>
                        </div>
                        <span className="font-mono tabular-nums text-slate-400 shrink-0">
                          {act.createdAt.slice(0, 10)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
