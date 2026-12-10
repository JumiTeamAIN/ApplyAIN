import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  deleteUser,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { AnalyticsView } from './components/AnalyticsView';
import { ApplicationTrackerView } from './components/ApplicationTrackerView';
import { CandidateProfileView } from './components/CandidateProfileView';
import { CareerAdvisorView } from './components/CareerAdvisorView';
import { DashboardView } from './components/DashboardView';
import { EmailIntelligenceView } from './components/EmailIntelligenceView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { JobDiscoveryView } from './components/JobDiscoveryView';
import { PlatformOwnerView } from './components/PlatformOwnerView';
import { PreferencesView } from './components/PreferencesView';
import { SecurityPrivacyView } from './components/SecurityPrivacyView';
import { WorkspaceShell } from './components/WorkspaceShell';
import {
  DEMO_ACTIVITIES,
  DEMO_AUDIT_LOGS,
  DEMO_EMAILS,
  DEMO_JOBS,
  DEMO_PREFERENCES,
  DEMO_PROFILE,
} from './data/demoData';
import { computePipelineAnalytics } from './lib/analytics';
import { apiDelete, apiGetJson, apiPostJson } from './lib/apiClient';
import {
  auth,
  clearGmailAccessToken,
  FIREBASE_PROJECT_ID,
  FIRESTORE_DATABASE_ID,
  googleProvider,
  sanitizeFirestoreErrorForUser,
} from './lib/firebase';
import {
  appendAuditLog,
  consolidateJobDuplicateSource,
  createDefaultPreferences,
  createDiscoveryRunDoc,
  createEmptyCandidateProfile,
  createUserEmailRecord,
  createUserJob,
  deleteAllUserFirestoreData,
  deleteSearchProfileDoc,
  deleteUserJob,
  ensureUserWorkspace,
  fetchDiscoveryRuns,
  fetchDiscoverySchedule,
  fetchJobActivity,
  fetchSearchProfiles,
  fetchUserAuditLogs,
  fetchUserEmails,
  fetchUserJobs,
  purgeExpiredUserEmails,
  saveCandidateProfileDoc,
  saveCareerPreferencesDoc,
  saveDiscoveryScheduleDoc,
  saveSearchProfileDoc,
  saveUserJobQualification,
  updateUserAccountSettings,
  updateUserEmailRecord,
  updateUserJobStatus,
  updateUserJobVerification,
} from './lib/firestoreStore';
import type {
  AuditLog,
  CandidateProfile,
  CareerPreferencesMap,
  DiscoveryRunSummary,
  DiscoverySchedule,
  EmailClassification,
  JobActivity,
  JobRecord,
  JobStatus,
  PostingAvailabilityStatus,
  QualificationAnalysis,
  RecruitmentEmail,
  SearchProfile,
  UserAccount,
  WorkspaceSection,
} from './types/applyain';

function AppWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(true);
  const [activeSection, setActiveSection] = useState<WorkspaceSection>('dashboard');
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [workspaceLoadFailed, setWorkspaceLoadFailed] = useState(false);
  const [workspaceError, setWorkspaceError] = useState('');

  const [account, setAccount] = useState<UserAccount | null>(null);
  const [isPlatformOwner, setIsPlatformOwner] = useState(false);
  const [liveProfile, setLiveProfile] = useState<CandidateProfile>(() =>
    createEmptyCandidateProfile('guest'),
  );
  const [livePreferences, setLivePreferences] = useState<CareerPreferencesMap>(() =>
    createDefaultPreferences(),
  );
  const [liveSearchProfiles, setLiveSearchProfiles] = useState<SearchProfile[]>([]);
  const [liveSchedule, setLiveSchedule] = useState<DiscoverySchedule | undefined>(undefined);
  const [liveDiscoveryRuns, setLiveDiscoveryRuns] = useState<DiscoveryRunSummary[]>([]);
  const [liveJobs, setLiveJobs] = useState<JobRecord[]>([]);
  const [liveEmails, setLiveEmails] = useState<RecruitmentEmail[]>([]);
  const [liveAuditLogs, setLiveAuditLogs] = useState<AuditLog[]>([]);

  const loadLiveWorkspace = useCallback(async (signedInUser: User) => {
    setLoadingWorkspace(true);
    setWorkspaceLoadFailed(false);
    setWorkspaceError('');
    try {
      const ws = await ensureUserWorkspace(
        signedInUser.uid,
        signedInUser.email || '',
        signedInUser.displayName,
      );
      setAccount(ws.account);
      setLiveProfile(ws.profile);
      setLivePreferences(ws.preferences);

      const [jobs, emails, logs, sProfiles, dRuns, dSched, caps] = await Promise.all([
        fetchUserJobs(signedInUser.uid),
        fetchUserEmails(signedInUser.uid),
        fetchUserAuditLogs(signedInUser.uid),
        fetchSearchProfiles(signedInUser.uid),
        fetchDiscoveryRuns(signedInUser.uid),
        fetchDiscoverySchedule(signedInUser.uid),
        apiGetJson<{ isPlatformOwner: boolean }>('/api/me/capabilities').catch(() => ({
          isPlatformOwner: false,
        })),
      ]);
      setLiveJobs(jobs);
      setLiveEmails(emails);
      setLiveAuditLogs(logs);
      setLiveSearchProfiles(sProfiles);
      setLiveDiscoveryRuns(dRuns);
      setLiveSchedule(dSched);
      setIsPlatformOwner(Boolean(caps.isPlatformOwner));
    } catch (error) {
      setWorkspaceLoadFailed(true);
      setWorkspaceError(sanitizeFirestoreErrorForUser(error));
    } finally {
      setLoadingWorkspace(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (currentUser) {
        setIsDemoMode(false);
        void loadLiveWorkspace(currentUser);
      } else {
        setAccount(null);
        setIsPlatformOwner(false);
        setWorkspaceLoadFailed(false);
        setWorkspaceError('');
        setLiveJobs([]);
        setLiveEmails([]);
        setLiveAuditLogs([]);
        setLiveSearchProfiles([]);
        setLiveSchedule(undefined);
        setLiveDiscoveryRuns([]);
      }
    });
    return unsubscribe;
  }, [loadLiveWorkspace]);

  const handleSignIn = async () => {
    setWorkspaceError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch {
      setWorkspaceError('Google sign-in was cancelled or could not be completed. Please try again.');
    }
  };

  const handleSignOut = async () => {
    clearGmailAccessToken();
    await signOut(auth);
    setIsPlatformOwner(false);
    setWorkspaceLoadFailed(false);
    setWorkspaceError('');
    setIsDemoMode(true);
    setActiveSection('dashboard');
  };

  const effectiveProfile = isDemoMode ? DEMO_PROFILE : liveProfile;
  const effectivePreferences = isDemoMode ? DEMO_PREFERENCES : livePreferences;
  const effectiveJobs = isDemoMode ? DEMO_JOBS : liveJobs;
  const effectiveEmails = isDemoMode ? DEMO_EMAILS : liveEmails;
  const effectiveAuditLogs = isDemoMode ? DEMO_AUDIT_LOGS : liveAuditLogs;

  const analytics = useMemo(
    () => computePipelineAnalytics(effectiveJobs, effectiveEmails),
    [effectiveJobs, effectiveEmails],
  );

  const pendingReviewCount = useMemo(
    () => effectiveEmails.filter((e) => e.statusAction === 'queued_manual_review').length,
    [effectiveEmails],
  );

  const refreshAuditLogs = async (uid: string) => {
    const logs = await fetchUserAuditLogs(uid);
    setLiveAuditLogs(logs);
  };

  // Handlers
  const handleUpdateGoals = async (dailyGoal: number, weeklyGoal: number) => {
    if (!user || isDemoMode) return;
    await updateUserAccountSettings(user.uid, { dailyGoal, weeklyGoal });
    setAccount((prev) => (prev ? { ...prev, dailyGoal, weeklyGoal } : prev));
    await appendAuditLog(
      user.uid,
      'GOALS_UPDATED',
      'UserAccount',
      `Updated goals to ${dailyGoal}/day and ${weeklyGoal}/week.`,
    );
    await refreshAuditLogs(user.uid);
  };

  const handleSaveProfile = async (
    updated: CandidateProfile,
    auditMessage?: string,
  ) => {
    if (!user || isDemoMode) return;
    const scoped: CandidateProfile = { ...updated, ownerId: user.uid };
    await saveCandidateProfileDoc(user.uid, scoped);
    setLiveProfile(scoped);
    await appendAuditLog(
      user.uid,
      updated.verificationStatus === 'verified' ? 'PROFILE_VERIFIED' : 'PROFILE_UPDATED',
      'CandidateProfile',
      auditMessage || 'Updated candidate profile.',
    );
    await refreshAuditLogs(user.uid);
  };

  const handleSavePreferences = async (updated: CareerPreferencesMap) => {
    if (!user || isDemoMode) return;
    await saveCareerPreferencesDoc(user.uid, updated);
    setLivePreferences(updated);
    await appendAuditLog(
      user.uid,
      'PREFERENCES_UPDATED',
      'CareerPreferences',
      'Updated career preferences and mandatory/preferred/flexible restrictions.',
    );
    await refreshAuditLogs(user.uid);
  };

  const handleSaveSearchProfile = async (
    input: Omit<SearchProfile, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string },
  ) => {
    if (!user || isDemoMode) return;
    const saved = await saveSearchProfileDoc(user.uid, input);
    setLiveSearchProfiles((prev) => {
      const idx = prev.findIndex((item) => item.id === saved.id);
      if (idx >= 0) {
        return prev.map((item) => (item.id === saved.id ? saved : item));
      }
      return [saved, ...prev];
    });
    await appendAuditLog(
      user.uid,
      'SEARCH_PROFILE_SAVED',
      'SearchProfile',
      `Saved career search profile "${saved.name}".`,
      saved.id,
    );
    await refreshAuditLogs(user.uid);
  };

  const handleDeleteSearchProfile = async (profileId: string) => {
    if (!user || isDemoMode) return;
    await deleteSearchProfileDoc(user.uid, profileId);
    setLiveSearchProfiles((prev) => prev.filter((item) => item.id !== profileId));
    await appendAuditLog(
      user.uid,
      'SEARCH_PROFILE_DELETED',
      'SearchProfile',
      'Removed career search profile.',
      profileId,
    );
    await refreshAuditLogs(user.uid);
  };

  const handleSaveSchedule = async (schedule: DiscoverySchedule) => {
    if (!user || isDemoMode) return;
    const saved = await saveDiscoveryScheduleDoc(user.uid, schedule);
    setLiveSchedule(saved);
    await appendAuditLog(
      user.uid,
      'DISCOVERY_SCHEDULE_SAVED',
      'DiscoverySchedule',
      `Updated daily discovery schedule (${saved.enabled ? 'enabled' : 'disabled'}, ${saved.frequency} at ${saved.preferredTime}).`,
    );
    await refreshAuditLogs(user.uid);
  };

  const handleSaveDiscoveredJob = async (
    payload: Omit<
      JobRecord,
      'id' | 'ownerId' | 'isDuplicate' | 'duplicateOfJobId' | 'status' | 'createdAt' | 'updatedAt'
    >,
    isDuplicate: boolean,
    duplicateOfJobId: string | null,
    runQualification: boolean,
    precomputedQualification?: QualificationAnalysis,
    searchProfileMeta?: { id?: string; name?: string },
  ) => {
    if (!user || isDemoMode) return;

    let analysis: QualificationAnalysis | undefined = precomputedQualification;
    let initialStatus: JobStatus = 'New';

    const tempJob = {
      ...payload,
      id: 'temp',
      ownerId: user.uid,
      isDuplicate,
      status: 'New' as JobStatus,
    } as JobRecord;

    if (!analysis && runQualification) {
      const res = await apiPostJson<{ analysis: QualificationAnalysis }>(
        '/api/ai/qualify-job',
        {
          job: tempJob,
          profile: liveProfile,
          preferences: livePreferences,
        },
      );
      analysis = res.analysis;
    }

    if (analysis && (!analysis.eligible || analysis.mandatoryConflicts.length > 0)) {
      initialStatus = 'Qualification conflict';
    }

    const created = await createUserJob(user.uid, {
      ...payload,
      isDuplicate,
      duplicateOfJobId: duplicateOfJobId || undefined,
      searchProfileId: searchProfileMeta?.id,
      searchProfileName: searchProfileMeta?.name,
      status: initialStatus,
      qualificationAnalysis: analysis,
    });

    setLiveJobs((prev) => [created, ...prev]);
    await appendAuditLog(
      user.uid,
      'JOB_DISCOVERED',
      'JobRecord',
      `Added "${created.title}" at ${created.employer} (${created.originalSource}).`,
      created.id,
    );
    await refreshAuditLogs(user.uid);
    return created;
  };

  const handleConsolidateDuplicates = async (
    items: Array<{ existingJobId: string; newSource: string }>,
  ) => {
    if (!user || isDemoMode || items.length === 0) return;
    for (const item of items) {
      const target = liveJobs.find((j) => j.id === item.existingJobId);
      if (!target) continue;
      const updatedSources = await consolidateJobDuplicateSource(user.uid, target, item.newSource);
      setLiveJobs((prev) =>
        prev.map((j) =>
          j.id === target.id
            ? { ...j, additionalSources: updatedSources, dateLastVerified: new Date().toISOString() }
            : j,
        ),
      );
    }
  };

  const handleRecordDiscoveryRun = async (
    run: Omit<DiscoveryRunSummary, 'id' | 'ownerId' | 'createdAt'>,
  ) => {
    if (!user || isDemoMode) return;
    const createdRun = await createDiscoveryRunDoc(user.uid, run);
    setLiveDiscoveryRuns((prev) => [createdRun, ...prev]);
  };

  const handleVerifyExistingJob = async (job: JobRecord) => {
    if (!user || isDemoMode) return;
    const res = await apiPostJson<{
      verifiedAt: string;
      isExpired: boolean;
      postingStatus: PostingAvailabilityStatus;
      note: string;
    }>('/api/discovery/verify-url', { url: job.applicationUrl });

    const nextStatus: JobStatus | undefined = res.isExpired ? 'Position closed' : undefined;
    await updateUserJobVerification(user.uid, job.id, {
      dateLastVerified: res.verifiedAt,
      isExpired: res.isExpired,
      postingStatus: res.postingStatus,
      verificationNote: res.note,
      status: nextStatus,
    });

    setLiveJobs((prev) =>
      prev.map((item) =>
        item.id === job.id
          ? {
              ...item,
              dateLastVerified: res.verifiedAt,
              isExpired: res.isExpired,
              postingStatus: res.postingStatus,
              verificationNote: res.note,
              status: nextStatus ?? item.status,
            }
          : item,
      ),
    );
  };

  const handleUpdateJobStatus = async (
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
  ) => {
    if (!user || isDemoMode) return;
    await updateUserJobStatus(user.uid, job.id, {
      fromStatus: job.status,
      toStatus,
      appliedAt: appliedAt || undefined,
      resumeVersionUsed: resumeVersionUsed || undefined,
      recruiterName: extra?.recruiterName,
      recruiterEmail: extra?.recruiterEmail,
      hiringManager: extra?.hiringManager,
      archived: extra?.archived,
      notes,
      actor: 'user',
    });

    setLiveJobs((prev) =>
      prev.map((item) =>
        item.id === job.id
          ? {
              ...item,
              status: toStatus,
              appliedAt: appliedAt || item.appliedAt,
              resumeVersionUsed,
              recruiterName: extra?.recruiterName ?? item.recruiterName,
              recruiterEmail: extra?.recruiterEmail ?? item.recruiterEmail,
              hiringManager: extra?.hiringManager ?? item.hiringManager,
              archived: extra?.archived ?? item.archived,
              notes,
            }
          : item,
      ),
    );
  };

  const handleRunQualification = async (job: JobRecord): Promise<QualificationAnalysis> => {
    if (!user || isDemoMode) {
      throw new Error('Sign in and switch to Live Workspace to run AI evaluation.');
    }
    const res = await apiPostJson<{ analysis: QualificationAnalysis }>('/api/ai/qualify-job', {
      job,
      profile: liveProfile,
      preferences: livePreferences,
    });
    const nextStatus: JobStatus | undefined =
      !res.analysis.eligible && job.status === 'New'
        ? 'Qualification conflict'
        : undefined;
    await saveUserJobQualification(user.uid, job.id, res.analysis, nextStatus);
    setLiveJobs((prev) =>
      prev.map((item) =>
        item.id === job.id
          ? {
              ...item,
              qualificationAnalysis: res.analysis,
              status: nextStatus ?? item.status,
            }
          : item,
      ),
    );
    return res.analysis;
  };

  const handleSaveOverride = async (
    job: JobRecord,
    overrideScore: number | null,
    overrideNote: string,
  ) => {
    if (!user || isDemoMode || !job.qualificationAnalysis) return;
    const updatedAnalysis: QualificationAnalysis = {
      ...job.qualificationAnalysis,
      manualOverrideScore: overrideScore,
      manualOverrideNote: overrideNote,
    };
    await saveUserJobQualification(user.uid, job.id, updatedAnalysis);
    setLiveJobs((prev) =>
      prev.map((item) =>
        item.id === job.id ? { ...item, qualificationAnalysis: updatedAnalysis } : item,
      ),
    );
    await appendAuditLog(
      user.uid,
      'QUALIFICATION_OVERRIDE',
      'JobRecord',
      `Set manual score override (${overrideScore ?? 'cleared'}) for ${job.title}.`,
      job.id,
    );
    await refreshAuditLogs(user.uid);
  };

  const handleDeleteJob = async (jobId: string) => {
    if (!user || isDemoMode) return;
    await deleteUserJob(user.uid, jobId);
    setLiveJobs((prev) => prev.filter((j) => j.id !== jobId));
  };

  const loadJobActivities = async (jobId: string): Promise<JobActivity[]> => {
    if (isDemoMode) {
      return DEMO_ACTIVITIES[jobId] || [];
    }
    if (!user) return [];
    return await fetchJobActivity(user.uid, jobId);
  };

  const handleUpdateGmailSettings = async (patch: {
    gmailConnected?: boolean;
    gmailEmail?: string;
    gmailLabel?: string;
    gmailSyncFrequencyHours?: number;
    gmailLastSyncedAt?: string;
  }) => {
    if (!user || isDemoMode) return;
    await updateUserAccountSettings(user.uid, patch);
    setAccount((prev) => (prev ? { ...prev, ...patch } : prev));
    if (patch.gmailConnected !== undefined) {
      await appendAuditLog(
        user.uid,
        patch.gmailConnected ? 'GMAIL_CONNECTED' : 'GMAIL_DISCONNECTED',
        'UserAccount',
        patch.gmailConnected
          ? `Connected Gmail read-only (${patch.gmailEmail || 'authorized account'}).`
          : 'Disconnected Gmail integration.',
      );
      await refreshAuditLogs(user.uid);
    }
  };

  const handleRecordAnalyzedEmail = async (payload: {
    gmailMessageId?: string;
    gmailThreadId?: string;
    receivedAt?: string;
    subject: string;
    senderEmail: string;
    bodyExcerpt: string;
    employerGuess: string;
    classification: EmailClassification;
    confidence: number;
    matchedJobId: string;
    matchConfidence: number;
    matchEvidence: string;
    recommendedStatus: JobStatus | null;
    shouldAutoApply: boolean;
  }) => {
    if (!user || isDemoMode) return;

    if (
      payload.gmailMessageId &&
      liveEmails.some((e) => e.gmailMessageId === payload.gmailMessageId)
    ) {
      return;
    }

    const matchedJob = liveJobs.find((j) => j.id === payload.matchedJobId);
    const shouldApply = Boolean(
      payload.shouldAutoApply && matchedJob && payload.recommendedStatus,
    );

    const createdEmail = await createUserEmailRecord(user.uid, {
      gmailMessageId: payload.gmailMessageId,
      gmailThreadId: payload.gmailThreadId,
      subject: payload.subject,
      senderEmail: payload.senderEmail,
      employerGuess: payload.employerGuess,
      receivedAt: payload.receivedAt || new Date().toISOString(),
      bodyExcerpt: payload.bodyExcerpt,
      classification: payload.classification,
      confidence: payload.confidence,
      matchedJobId: payload.matchedJobId || undefined,
      matchConfidence: payload.matchConfidence,
      matchEvidence: payload.matchEvidence,
      statusAction: shouldApply ? 'auto_applied' : 'queued_manual_review',
      appliedFromStatus: shouldApply && matchedJob ? matchedJob.status : undefined,
      appliedToStatus:
        shouldApply && payload.recommendedStatus ? payload.recommendedStatus : undefined,
    });

    if (shouldApply && matchedJob && payload.recommendedStatus) {
      await updateUserJobStatus(user.uid, matchedJob.id, {
        fromStatus: matchedJob.status,
        toStatus: payload.recommendedStatus,
        actor: 'email_automation',
        activitySummary: `Automated status update from email "${payload.subject}" (${Math.round(payload.confidence * 100)}% match).`,
        reversible: true,
      });
      setLiveJobs((prev) =>
        prev.map((j) =>
          j.id === matchedJob.id ? { ...j, status: payload.recommendedStatus! } : j,
        ),
      );
      await appendAuditLog(
        user.uid,
        'EMAIL_AUTO_STATUS_UPDATE',
        'JobRecord',
        `Email "${payload.subject}" updated ${matchedJob.title} from ${matchedJob.status} to ${payload.recommendedStatus}.`,
        matchedJob.id,
      );
    }

    setLiveEmails((prev) => [createdEmail, ...prev]);
    await refreshAuditLogs(user.uid);
  };

  const handleApproveQueuedEmail = async (
    email: RecruitmentEmail,
    jobId: string,
    toStatus: JobStatus,
  ) => {
    if (!user || isDemoMode) return;
    const job = liveJobs.find((j) => j.id === jobId);
    if (!job) return;

    await updateUserEmailRecord(user.uid, email.id, {
      matchedJobId: job.id,
      matchConfidence: 1,
      statusAction: 'approved',
      appliedFromStatus: job.status,
      appliedToStatus: toStatus,
    });

    await updateUserJobStatus(user.uid, job.id, {
      fromStatus: job.status,
      toStatus,
      actor: 'user',
      activitySummary: `Approved queued email "${email.subject}" -> ${toStatus}.`,
      reversible: false,
    });

    setLiveJobs((prev) =>
      prev.map((j) => (j.id === job.id ? { ...j, status: toStatus } : j)),
    );
    setLiveEmails((prev) =>
      prev.map((e) =>
        e.id === email.id
          ? {
              ...e,
              matchedJobId: job.id,
              statusAction: 'approved',
              appliedFromStatus: job.status,
              appliedToStatus: toStatus,
            }
          : e,
      ),
    );
  };

  const handleDismissQueuedEmail = async (email: RecruitmentEmail) => {
    if (!user || isDemoMode) return;
    await updateUserEmailRecord(user.uid, email.id, { statusAction: 'dismissed' });
    setLiveEmails((prev) =>
      prev.map((e) => (e.id === email.id ? { ...e, statusAction: 'dismissed' } : e)),
    );
  };

  const handleReverseAutomatedEmail = async (email: RecruitmentEmail) => {
    if (!user || isDemoMode || !email.matchedJobId || !email.appliedFromStatus) return;
    const job = liveJobs.find((j) => j.id === email.matchedJobId);
    if (!job) return;

    const revertStatus = email.appliedFromStatus as JobStatus;
    await updateUserJobStatus(user.uid, job.id, {
      fromStatus: job.status,
      toStatus: revertStatus,
      actor: 'user',
      activitySummary: `Reversed automated email update from "${email.subject}" back to ${revertStatus}.`,
      reversible: false,
    });

    await updateUserEmailRecord(user.uid, email.id, { statusAction: 'reversed' });

    setLiveJobs((prev) =>
      prev.map((j) => (j.id === job.id ? { ...j, status: revertStatus } : j)),
    );
    setLiveEmails((prev) =>
      prev.map((e) => (e.id === email.id ? { ...e, statusAction: 'reversed' } : e)),
    );

    await appendAuditLog(
      user.uid,
      'EMAIL_STATUS_REVERSED',
      'JobRecord',
      `Reversed automated status change on ${job.title} back to ${revertStatus}.`,
      job.id,
    );
    await refreshAuditLogs(user.uid);
  };

  const handleUpdateRetentionDays = async (days: number) => {
    if (!user || isDemoMode) return;
    await updateUserAccountSettings(user.uid, { emailRetentionDays: days });
    setAccount((prev) => (prev ? { ...prev, emailRetentionDays: days } : prev));
    await appendAuditLog(
      user.uid,
      'RETENTION_UPDATED',
      'UserAccount',
      `Updated email data retention window to ${days} days.`,
    );
    await refreshAuditLogs(user.uid);
  };

  const handlePurgeExpiredEmails = async (): Promise<number> => {
    if (!user || isDemoMode) return 0;
    const days = account?.emailRetentionDays ?? 90;
    const removed = await purgeExpiredUserEmails(user.uid, days);
    if (removed > 0) {
      const remaining = await fetchUserEmails(user.uid);
      setLiveEmails(remaining);
      await appendAuditLog(
        user.uid,
        'EMAILS_PURGED',
        'RecruitmentEmail',
        `Purged ${removed} emails exceeding ${days}-day retention policy.`,
      );
      await refreshAuditLogs(user.uid);
    }
    return removed;
  };

  const handleDeleteAccountAndData = async () => {
    if (!user || isDemoMode) return;
    await apiDelete('/api/account/storage');
    await deleteAllUserFirestoreData(user.uid);
    try {
      await deleteUser(user);
    } catch {
      await signOut(auth);
    }
    setIsDemoMode(true);
  };

  return (
    <WorkspaceShell
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      isDemoMode={isDemoMode}
      onToggleDemoMode={setIsDemoMode}
      user={
        user
          ? { uid: user.uid, email: user.email, displayName: user.displayName }
          : null
      }
      isPlatformOwner={isPlatformOwner}
      authReady={authReady}
      onSignIn={handleSignIn}
      onSignOut={handleSignOut}
      pendingReviewCount={pendingReviewCount}
    >
      {workspaceError && !workspaceLoadFailed && (
        <div className="mb-6 text-sm text-red-900 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          {workspaceError}
        </div>
      )}

      {!isDemoMode && !user && authReady ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4 max-w-xl mx-auto my-8">
          <h2 className="font-display text-xl font-bold text-slate-900">
            Sign in to access your private Live Workspace
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Your candidate profile, PDF/DOCX resumes, career preferences, and tracked applications are strictly isolated per Google account. Or switch to Demonstration Mode in the top bar to explore fictional sample data.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => void handleSignIn()}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
            >
              Sign in with Google
            </button>
            <button
              type="button"
              onClick={() => setIsDemoMode(true)}
              className="px-5 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
            >
              Explore Demonstration Mode
            </button>
          </div>
        </div>
      ) : loadingWorkspace && !isDemoMode ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4">
          <div className="h-5 w-48 bg-slate-200 rounded animate-pulse" />
          <div className="h-24 w-full bg-slate-100 rounded animate-pulse" />
          <div className="h-40 w-full bg-slate-100 rounded animate-pulse" />
        </div>
      ) : !isDemoMode && user && workspaceLoadFailed ? (
        <div className="bg-white border border-red-200 rounded-xl p-8 max-w-xl mx-auto my-8 space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Unable to Connect to Workspace Database
          </h2>
          <p className="text-sm text-slate-700 leading-relaxed">
            {workspaceError ||
              'Your saved records and metrics could not be retrieved right now. ApplyAIN has hidden empty metrics so placeholder numbers are not mistaken for your saved workspace data.'}
          </p>
          <div className="text-xs font-mono text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            Target project: {FIREBASE_PROJECT_ID} · Named database: {FIRESTORE_DATABASE_ID}
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => void loadLiveWorkspace(user)}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
            >
              Retry Connection
            </button>
            <button
              type="button"
              onClick={() => setIsDemoMode(true)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
            >
              Explore Demonstration Mode
            </button>
          </div>
        </div>
      ) : (
        <>
          {activeSection === 'dashboard' && (
            <DashboardView
              analytics={analytics}
              jobs={effectiveJobs}
              profile={effectiveProfile}
              account={account}
              discoveryRuns={isDemoMode ? [] : liveDiscoveryRuns}
              discoverySchedule={isDemoMode ? undefined : liveSchedule}
              pendingReviewCount={pendingReviewCount}
              isDemoMode={isDemoMode}
              isSignedIn={Boolean(user)}
              onNavigate={setActiveSection}
              onUpdateGoals={handleUpdateGoals}
            />
          )}
          {activeSection === 'profile' && (
            <CandidateProfileView
              uid={user?.uid || null}
              profile={effectiveProfile}
              isDemoMode={isDemoMode}
              isSignedIn={Boolean(user)}
              onSaveProfile={handleSaveProfile}
            />
          )}
          {activeSection === 'advisor' && (
            <CareerAdvisorView
              key={isDemoMode ? 'demo' : user?.uid || 'guest'}
              profile={effectiveProfile}
              preferences={effectivePreferences}
              isDemoMode={isDemoMode}
              isSignedIn={Boolean(user)}
              onSave={handleSavePreferences}
              onDiscover={() => setActiveSection('discovery')}
            />
          )}
          {activeSection === 'preferences' && (
            <PreferencesView
              preferences={effectivePreferences}
              searchProfiles={isDemoMode ? [] : liveSearchProfiles}
              jobs={effectiveJobs}
              isDemoMode={isDemoMode}
              isSignedIn={Boolean(user)}
              onSavePreferences={handleSavePreferences}
              onSaveSearchProfile={handleSaveSearchProfile}
              onDeleteSearchProfile={handleDeleteSearchProfile}
            />
          )}
          {activeSection === 'discovery' && (
            <JobDiscoveryView
              profile={effectiveProfile}
              preferences={effectivePreferences}
              searchProfiles={isDemoMode ? [] : liveSearchProfiles}
              discoverySchedule={isDemoMode ? undefined : liveSchedule}
              discoveryRuns={isDemoMode ? [] : liveDiscoveryRuns}
              existingJobs={effectiveJobs}
              isDemoMode={isDemoMode}
              isSignedIn={Boolean(user)}
              onSaveDiscoveredJob={handleSaveDiscoveredJob}
              onConsolidateDuplicates={handleConsolidateDuplicates}
              onRecordDiscoveryRun={handleRecordDiscoveryRun}
              onSaveSchedule={handleSaveSchedule}
              onVerifyExistingJob={handleVerifyExistingJob}
            />
          )}
          {activeSection === 'tracker' && (
            <ApplicationTrackerView
              jobs={effectiveJobs}
              profile={effectiveProfile}
              isDemoMode={isDemoMode}
              isSignedIn={Boolean(user)}
              onUpdateStatus={handleUpdateJobStatus}
              onRunQualification={handleRunQualification}
              onSaveOverride={handleSaveOverride}
              onDeleteJob={handleDeleteJob}
              loadJobActivities={loadJobActivities}
            />
          )}
          {activeSection === 'emails' && (
            <EmailIntelligenceView
              emails={effectiveEmails}
              jobs={effectiveJobs}
              account={account}
              isDemoMode={isDemoMode}
              isSignedIn={Boolean(user)}
              onUpdateGmailSettings={handleUpdateGmailSettings}
              onRecordAnalyzedEmail={handleRecordAnalyzedEmail}
              onApproveQueuedEmail={handleApproveQueuedEmail}
              onDismissQueuedEmail={handleDismissQueuedEmail}
              onReverseAutomatedEmail={handleReverseAutomatedEmail}
            />
          )}
          {activeSection === 'analytics' && (
            <AnalyticsView analytics={analytics} isDemoMode={isDemoMode} />
          )}
          {activeSection === 'security' && (
            <SecurityPrivacyView
              account={account}
              auditLogs={effectiveAuditLogs}
              isDemoMode={isDemoMode}
              isSignedIn={Boolean(user)}
              onUpdateRetentionDays={handleUpdateRetentionDays}
              onPurgeExpiredEmails={handlePurgeExpiredEmails}
              onDeleteAccountAndData={handleDeleteAccountAndData}
            />
          )}
          {activeSection === 'owner' && !isDemoMode && isPlatformOwner && (
            <PlatformOwnerView />
          )}
        </>
      )}
    </WorkspaceShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppWorkspace />
    </ErrorBoundary>
  );
}
