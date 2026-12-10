import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AuditLog,
  CandidateProfile,
  CareerPreferencesMap,
  DiscoveryRunSummary,
  DiscoverySchedule,
  JobActivity,
  JobRecord,
  JobStatus,
  PostingAvailabilityStatus,
  QualificationAnalysis,
  RecruitmentEmail,
  SearchProfile,
  UserAccount,
} from '../types/applyain';

export function createDefaultPreferences(): CareerPreferencesMap {
  return {
    targetJobTitles: { classification: 'preferred', value: [] },
    desiredFunctions: { classification: 'preferred', value: [] },
    compensation: {
      classification: 'preferred',
      value: { minAmount: null, preferredAmount: null, currency: 'USD' },
    },
    geographicLocation: {
      classification: 'flexible',
      value: { cityRegion: '', searchRadiusMiles: 35 },
    },
    workArrangements: { classification: 'preferred', value: ['Remote', 'Hybrid'] },
    relocation: {
      classification: 'flexible',
      value: { openToRelocation: false, notes: '' },
    },
    educationCompleted: {
      classification: 'flexible',
      value: { highestLevel: '', fields: [] },
    },
    certificationsHeld: { classification: 'flexible', value: [] },
    employmentTypes: { classification: 'required', value: ['Full-time'] },
    industries: {
      classification: 'flexible',
      value: { preferred: [], excluded: [] },
    },
    travelRestriction: {
      classification: 'preferred',
      value: { maxTravelPercent: 15, notes: '' },
    },
    excludedEmployers: { classification: 'required', value: [] },
    responsibilities: {
      classification: 'preferred',
      value: { preferred: [], excluded: [] },
    },
    workAuthorization: {
      classification: 'required',
      value: { status: 'Authorized to work', requiresSponsorship: false },
    },
  };
}

export function createDefaultSchedule(uid: string): DiscoverySchedule {
  return {
    ownerId: uid,
    enabled: false,
    frequency: 'daily',
    preferredTime: '08:00',
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Los_Angeles',
    maxLeadsPerSearch: 8,
    minQualificationThreshold: 60,
    activeSearchProfileIds: [],
    notificationsEnabled: true,
    schedulerProvisioned: false,
    lastRunAt: '',
    nextRunAt: '',
    lastRunStatus: 'Not yet executed',
  };
}

export function createEmptyCandidateProfile(uid: string): CandidateProfile {
  return {
    ownerId: uid,
    fullName: '',
    headline: '',
    location: '',
    summary: '',
    resumeFileName: '',
    resumeMimeType: '',
    resumeStorageKey: '',
    resumeStorageProvider: 'none',
    resumeSizeBytes: 0,
    resumeUploadedAt: '',
    extractionStatus: 'idle',
    extractionError: '',
    verificationStatus: 'unverified',
    verifiedAt: '',
    employmentHistory: [],
    education: [],
    certifications: [],
    technicalSkills: [],
    transferableSkills: [],
    leadershipExperience: [],
    accomplishments: [],
    projects: [],
    resumeVersions: [
      {
        id: 'rv_primary',
        label: 'Primary Verified Resume',
        targetFocus: 'Core target roles',
        updatedAt: new Date().toISOString(),
      },
    ],
  };
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

function formatIsoTimestamp(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

export async function appendAuditLog(
  uid: string,
  action: string,
  entityType: string,
  details: string,
  entityId?: string,
): Promise<void> {
  const logId = `log_${crypto.randomUUID().slice(0, 12)}`;
  const path = `users/${uid}/auditLogs/${logId}`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'auditLogs', logId),
      stripUndefined({
        ownerId: uid,
        action: action.slice(0, 120),
        entityType: entityType.slice(0, 64),
        entityId: entityId ? entityId.slice(0, 128) : undefined,
        details: details.slice(0, 1000),
        createdAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function ensureUserWorkspace(
  uid: string,
  email: string,
  displayName?: string | null,
): Promise<{
  account: UserAccount;
  profile: CandidateProfile;
  preferences: CareerPreferencesMap;
}> {
  const userPath = `users/${uid}`;
  let account: UserAccount;

  try {
    const userSnap = await getDoc(doc(db, 'users', uid));
    if (!userSnap.exists()) {
      const initialAccount: UserAccount = {
        uid,
        email,
        displayName: (displayName || '').slice(0, 120),
        dailyGoal: 2,
        weeklyGoal: 10,
        emailRetentionDays: 90,
        gmailConnected: false,
        gmailEmail: '',
        gmailLabel: 'INBOX',
        gmailSyncFrequencyHours: 24,
      };
      await setDoc(doc(db, 'users', uid), {
        ...initialAccount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      account = initialAccount;
    } else {
      account = userSnap.data() as UserAccount;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const profilePath = `users/${uid}/profile/candidate`;
  let profile: CandidateProfile;
  try {
    const profSnap = await getDoc(doc(db, 'users', uid, 'profile', 'candidate'));
    if (!profSnap.exists()) {
      const emptyProfile = createEmptyCandidateProfile(uid);
      await setDoc(doc(db, 'users', uid, 'profile', 'candidate'), {
        ...emptyProfile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      profile = emptyProfile;
    } else {
      profile = {
        ...createEmptyCandidateProfile(uid),
        ...(profSnap.data() as Partial<CandidateProfile>),
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, profilePath);
  }

  const prefPath = `users/${uid}/preferences/career`;
  let preferences: CareerPreferencesMap;
  try {
    const prefSnap = await getDoc(doc(db, 'users', uid, 'preferences', 'career'));
    if (!prefSnap.exists()) {
      const defaults = createDefaultPreferences();
      await setDoc(doc(db, 'users', uid, 'preferences', 'career'), {
        ownerId: uid,
        preferences: defaults,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      preferences = defaults;
    } else {
      const raw = prefSnap.data() as { preferences?: CareerPreferencesMap };
      preferences = raw.preferences || createDefaultPreferences();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, prefPath);
  }

  return { account, profile, preferences };
}

export async function updateUserAccountSettings(
  uid: string,
  updates: Partial<
    Pick<
      UserAccount,
      | 'displayName'
      | 'dailyGoal'
      | 'weeklyGoal'
      | 'emailRetentionDays'
      | 'gmailConnected'
      | 'gmailEmail'
      | 'gmailLabel'
      | 'gmailSyncFrequencyHours'
      | 'gmailLastSyncedAt'
    >
  >,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(
      doc(db, 'users', uid),
      stripUndefined({
        ...updates,
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveCandidateProfileDoc(
  uid: string,
  profile: CandidateProfile,
): Promise<void> {
  const path = `users/${uid}/profile/candidate`;
  try {
    await updateDoc(
      doc(db, 'users', uid, 'profile', 'candidate'),
      stripUndefined({
        fullName: (profile.fullName || '').slice(0, 120),
        headline: (profile.headline || '').slice(0, 200),
        location: (profile.location || '').slice(0, 160),
        summary: (profile.summary || '').slice(0, 4000),
        resumeFileName: (profile.resumeFileName || '').slice(0, 255),
        resumeMimeType: (profile.resumeMimeType || '').slice(0, 120),
        resumeStorageKey: (profile.resumeStorageKey || '').slice(0, 255),
        resumeStorageProvider: profile.resumeStorageProvider || 'none',
        resumeSizeBytes:
          typeof profile.resumeSizeBytes === 'number'
            ? Math.max(0, Math.min(8388608, Math.round(profile.resumeSizeBytes)))
            : 0,
        resumeUploadedAt: (profile.resumeUploadedAt || '').slice(0, 64),
        extractionStatus: profile.extractionStatus || 'idle',
        extractionError: (profile.extractionError || '').slice(0, 500),
        verificationStatus: profile.verificationStatus,
        verifiedAt: (profile.verifiedAt || '').slice(0, 64),
        employmentHistory: profile.employmentHistory.slice(0, 30),
        education: profile.education.slice(0, 20),
        certifications: profile.certifications.slice(0, 30),
        technicalSkills: profile.technicalSkills.slice(0, 80),
        transferableSkills: profile.transferableSkills.slice(0, 50),
        leadershipExperience: profile.leadershipExperience.slice(0, 25),
        accomplishments: profile.accomplishments.slice(0, 30),
        projects: profile.projects.slice(0, 30),
        resumeVersions: profile.resumeVersions.slice(0, 15),
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveCareerPreferencesDoc(
  uid: string,
  preferences: CareerPreferencesMap,
): Promise<void> {
  const path = `users/${uid}/preferences/career`;
  try {
    await updateDoc(doc(db, 'users', uid, 'preferences', 'career'), {
      preferences,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// Multiple Career Search Profiles
export async function fetchSearchProfiles(uid: string): Promise<SearchProfile[]> {
  const path = `users/${uid}/searchProfiles`;
  try {
    const q = query(
      collection(db, 'users', uid, 'searchProfiles'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(25),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      ...(d.data() as Omit<SearchProfile, 'id'>),
      id: d.id,
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveSearchProfileDoc(
  uid: string,
  input: Omit<SearchProfile, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<SearchProfile> {
  const profileId = input.id || `sp_${crypto.randomUUID().slice(0, 12)}`;
  const path = `users/${uid}/searchProfiles/${profileId}`;
  try {
    const existingSnap = await getDoc(doc(db, 'users', uid, 'searchProfiles', profileId));
    if (existingSnap.exists()) {
      await updateDoc(doc(db, 'users', uid, 'searchProfiles', profileId), {
        name: input.name.slice(0, 120),
        enabled: Boolean(input.enabled),
        priority: input.priority,
        autoDiscover: Boolean(input.autoDiscover),
        preferences: input.preferences,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'searchProfiles', profileId), {
        ownerId: uid,
        name: input.name.slice(0, 120),
        enabled: Boolean(input.enabled),
        priority: input.priority,
        autoDiscover: Boolean(input.autoDiscover),
        preferences: input.preferences,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      ...input,
      id: profileId,
      ownerId: uid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSearchProfileDoc(uid: string, profileId: string): Promise<void> {
  const path = `users/${uid}/searchProfiles/${profileId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'searchProfiles', profileId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Discovery Schedule
export async function fetchDiscoverySchedule(uid: string): Promise<DiscoverySchedule> {
  const path = `users/${uid}/schedules/daily_discovery`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'schedules', 'daily_discovery'));
    if (!snap.exists()) {
      return createDefaultSchedule(uid);
    }
    return {
      ...createDefaultSchedule(uid),
      ...(snap.data() as Partial<DiscoverySchedule>),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveDiscoveryScheduleDoc(
  uid: string,
  schedule: DiscoverySchedule,
): Promise<DiscoverySchedule> {
  const path = `users/${uid}/schedules/daily_discovery`;
  try {
    const existingSnap = await getDoc(doc(db, 'users', uid, 'schedules', 'daily_discovery'));
    const payload = stripUndefined({
      ownerId: uid,
      enabled: Boolean(schedule.enabled),
      frequency: schedule.frequency,
      preferredTime: schedule.preferredTime.slice(0, 16),
      timeZone: schedule.timeZone.slice(0, 80),
      maxLeadsPerSearch: Math.max(1, Math.min(30, Math.round(schedule.maxLeadsPerSearch))),
      minQualificationThreshold: Math.max(
        0,
        Math.min(100, Math.round(schedule.minQualificationThreshold)),
      ),
      activeSearchProfileIds: schedule.activeSearchProfileIds.slice(0, 20),
      notificationsEnabled: Boolean(schedule.notificationsEnabled),
      schedulerProvisioned: Boolean(schedule.schedulerProvisioned),
      lastRunAt: (schedule.lastRunAt || '').slice(0, 64),
      nextRunAt: (schedule.nextRunAt || '').slice(0, 64),
      lastRunStatus: (schedule.lastRunStatus || '').slice(0, 240),
      updatedAt: serverTimestamp(),
    });

    if (existingSnap.exists()) {
      await updateDoc(doc(db, 'users', uid, 'schedules', 'daily_discovery'), payload);
    } else {
      await setDoc(doc(db, 'users', uid, 'schedules', 'daily_discovery'), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return { ...schedule, ownerId: uid };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// Discovery Runs
export async function fetchDiscoveryRuns(uid: string): Promise<DiscoveryRunSummary[]> {
  const path = `users/${uid}/discoveryRuns`;
  try {
    const q = query(
      collection(db, 'users', uid, 'discoveryRuns'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        ...(data as Omit<DiscoveryRunSummary, 'id' | 'createdAt'>),
        id: d.id,
        createdAt: formatIsoTimestamp(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createDiscoveryRunDoc(
  uid: string,
  run: Omit<DiscoveryRunSummary, 'id' | 'ownerId' | 'createdAt'>,
): Promise<DiscoveryRunSummary> {
  const runId = `run_${crypto.randomUUID().slice(0, 12)}`;
  const path = `users/${uid}/discoveryRuns/${runId}`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'discoveryRuns', runId),
      stripUndefined({
        ownerId: uid,
        trigger: run.trigger,
        searchProfileId: run.searchProfileId ? run.searchProfileId.slice(0, 128) : undefined,
        searchProfileName: run.searchProfileName ? run.searchProfileName.slice(0, 120) : undefined,
        queriesExecuted: run.queriesExecuted.slice(0, 25),
        sourcesUsed: run.sourcesUsed.slice(0, 30),
        discoveredCount: Math.max(0, Math.min(500, run.discoveredCount)),
        qualifiedCount: Math.max(0, Math.min(500, run.qualifiedCount)),
        reviewRequiredCount: Math.max(0, Math.min(500, run.reviewRequiredCount)),
        duplicateExcludedCount: Math.max(0, Math.min(500, run.duplicateExcludedCount)),
        restrictionExcludedCount: Math.max(0, Math.min(500, run.restrictionExcludedCount)),
        expiredCount: Math.max(0, Math.min(500, run.expiredCount)),
        sourceFailureCount: Math.max(0, Math.min(500, run.sourceFailureCount)),
        createdAt: serverTimestamp(),
      }),
    );
    return {
      ...run,
      id: runId,
      ownerId: uid,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// Jobs
export async function fetchUserJobs(uid: string): Promise<JobRecord[]> {
  const path = `users/${uid}/jobs`;
  try {
    const q = query(
      collection(db, 'users', uid, 'jobs'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(150),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      ...(d.data() as Omit<JobRecord, 'id'>),
      id: d.id,
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createUserJob(
  uid: string,
  input: Omit<JobRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
): Promise<JobRecord> {
  const jobId = `job_${crypto.randomUUID().slice(0, 12)}`;
  const path = `users/${uid}/jobs/${jobId}`;
  const cleanPayload = stripUndefined({
    ownerId: uid,
    employer: input.employer.slice(0, 180),
    title: input.title.slice(0, 200),
    location: input.location.slice(0, 180),
    workArrangement: input.workArrangement,
    employmentType: input.employmentType ? input.employmentType.slice(0, 64) : undefined,
    salaryDisclosed: Boolean(input.salaryDisclosed),
    salaryMin: input.salaryDisclosed ? input.salaryMin : undefined,
    salaryMax: input.salaryDisclosed ? input.salaryMax : undefined,
    salaryCurrency: input.salaryDisclosed ? input.salaryCurrency || 'USD' : undefined,
    description: input.description.slice(0, 25000),
    requiredQualifications: input.requiredQualifications.slice(0, 40),
    preferredQualifications: input.preferredQualifications.slice(0, 40),
    educationRequirements: input.educationRequirements.slice(0, 1000),
    educationCategory: input.educationCategory,
    postingUrl: input.postingUrl ? input.postingUrl.slice(0, 2048) : undefined,
    applicationUrl: input.applicationUrl.slice(0, 2048),
    originalSource: input.originalSource.slice(0, 160),
    additionalSources: input.additionalSources?.slice(0, 25),
    requisitionId: input.requisitionId ? input.requisitionId.slice(0, 80) : undefined,
    postingDate: input.postingDate ? input.postingDate.slice(0, 64) : undefined,
    dateDiscovered: input.dateDiscovered,
    dateLastVerified: input.dateLastVerified,
    postingStatus: input.postingStatus || (input.isExpired ? 'Expired' : 'Active'),
    verificationNote: input.verificationNote ? input.verificationNote.slice(0, 500) : undefined,
    isDuplicate: Boolean(input.isDuplicate),
    duplicateOfJobId: input.duplicateOfJobId || undefined,
    isRepost: Boolean(input.isRepost),
    repostedFromJobId: input.repostedFromJobId || undefined,
    isExpired: Boolean(input.isExpired),
    status: input.status,
    searchProfileId: input.searchProfileId ? input.searchProfileId.slice(0, 128) : undefined,
    searchProfileName: input.searchProfileName ? input.searchProfileName.slice(0, 120) : undefined,
    appliedAt: input.appliedAt || undefined,
    resumeVersionUsed: input.resumeVersionUsed || undefined,
    recruiterName: input.recruiterName ? input.recruiterName.slice(0, 120) : undefined,
    recruiterEmail: input.recruiterEmail ? input.recruiterEmail.slice(0, 320) : undefined,
    hiringManager: input.hiringManager ? input.hiringManager.slice(0, 120) : undefined,
    archived: Boolean(input.archived),
    notes: input.notes ? input.notes.slice(0, 4000) : undefined,
    qualificationAnalysis: input.qualificationAnalysis || undefined,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'users', uid, 'jobs', jobId), cleanPayload);
    await appendJobActivity(uid, jobId, {
      type: 'discovered',
      toStatus: input.status,
      summary: `Job added from ${input.originalSource}`,
      actor: input.searchProfileId ? 'discovery_engine' : 'user',
      reversible: false,
    });
    return {
      ...(input as JobRecord),
      id: jobId,
      ownerId: uid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function consolidateJobDuplicateSource(
  uid: string,
  job: JobRecord,
  newSource: string,
): Promise<string[]> {
  const path = `users/${uid}/jobs/${job.id}`;
  const currentSources = Array.isArray(job.additionalSources) ? job.additionalSources : [];
  if (
    job.originalSource.toLowerCase().includes(newSource.toLowerCase()) ||
    currentSources.some((s) => s.toLowerCase() === newSource.toLowerCase())
  ) {
    return currentSources;
  }
  const updatedSources = [...currentSources, newSource].slice(0, 25);
  try {
    await updateDoc(doc(db, 'users', uid, 'jobs', job.id), {
      dateLastVerified: new Date().toISOString(),
      additionalSources: updatedSources,
      updatedAt: serverTimestamp(),
    });
    return updatedSources;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserJobStatus(
  uid: string,
  jobId: string,
  options: {
    fromStatus: JobStatus;
    toStatus: JobStatus;
    appliedAt?: string;
    resumeVersionUsed?: string;
    recruiterName?: string;
    recruiterEmail?: string;
    hiringManager?: string;
    archived?: boolean;
    notes?: string;
    actor?: 'user' | 'email_automation' | 'ai_engine' | 'discovery_engine';
    activitySummary?: string;
    reversible?: boolean;
  },
): Promise<void> {
  const path = `users/${uid}/jobs/${jobId}`;
  try {
    await updateDoc(
      doc(db, 'users', uid, 'jobs', jobId),
      stripUndefined({
        status: options.toStatus,
        appliedAt: options.appliedAt,
        resumeVersionUsed: options.resumeVersionUsed,
        recruiterName:
          options.recruiterName !== undefined ? options.recruiterName.slice(0, 120) : undefined,
        recruiterEmail:
          options.recruiterEmail !== undefined ? options.recruiterEmail.slice(0, 320) : undefined,
        hiringManager:
          options.hiringManager !== undefined ? options.hiringManager.slice(0, 120) : undefined,
        archived: options.archived,
        notes: options.notes !== undefined ? options.notes.slice(0, 4000) : undefined,
        updatedAt: serverTimestamp(),
      }),
    );

    if (options.fromStatus !== options.toStatus || options.activitySummary) {
      await appendJobActivity(uid, jobId, {
        type: 'status_change',
        fromStatus: options.fromStatus,
        toStatus: options.toStatus,
        summary:
          options.activitySummary ||
          `Status changed from ${options.fromStatus} to ${options.toStatus}`,
        actor: options.actor || 'user',
        reversible: Boolean(options.reversible),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveUserJobQualification(
  uid: string,
  jobId: string,
  analysis: QualificationAnalysis,
  statusUpdate?: JobStatus,
): Promise<void> {
  const path = `users/${uid}/jobs/${jobId}`;
  try {
    await updateDoc(
      doc(db, 'users', uid, 'jobs', jobId),
      stripUndefined({
        qualificationAnalysis: analysis,
        status: statusUpdate,
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserJobVerification(
  uid: string,
  jobId: string,
  patch: {
    dateLastVerified: string;
    isExpired: boolean;
    postingStatus?: PostingAvailabilityStatus;
    verificationNote?: string;
    status?: JobStatus;
  },
): Promise<void> {
  const path = `users/${uid}/jobs/${jobId}`;
  try {
    await updateDoc(
      doc(db, 'users', uid, 'jobs', jobId),
      stripUndefined({
        dateLastVerified: patch.dateLastVerified,
        isExpired: patch.isExpired,
        postingStatus: patch.postingStatus,
        verificationNote: patch.verificationNote?.slice(0, 500),
        status: patch.status,
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserJob(uid: string, jobId: string): Promise<void> {
  const path = `users/${uid}/jobs/${jobId}`;
  try {
    const actSnap = await getDocs(
      query(
        collection(db, 'users', uid, 'jobs', jobId, 'activity'),
        where('ownerId', '==', uid),
        limit(100),
      ),
    );
    const batch = writeBatch(db);
    actSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'users', uid, 'jobs', jobId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function appendJobActivity(
  uid: string,
  jobId: string,
  entry: {
    type: string;
    fromStatus?: string;
    toStatus?: string;
    summary: string;
    actor: 'user' | 'email_automation' | 'ai_engine' | 'discovery_engine';
    reversible: boolean;
  },
): Promise<JobActivity> {
  const activityId = `act_${crypto.randomUUID().slice(0, 12)}`;
  const path = `users/${uid}/jobs/${jobId}/activity/${activityId}`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'jobs', jobId, 'activity', activityId),
      stripUndefined({
        ownerId: uid,
        jobId,
        type: entry.type.slice(0, 64),
        fromStatus: entry.fromStatus,
        toStatus: entry.toStatus,
        summary: entry.summary.slice(0, 500),
        actor: entry.actor,
        reversible: entry.reversible,
        reversed: false,
        createdAt: serverTimestamp(),
      }),
    );
    return {
      id: activityId,
      ownerId: uid,
      jobId,
      type: entry.type,
      fromStatus: entry.fromStatus,
      toStatus: entry.toStatus,
      summary: entry.summary,
      actor: entry.actor,
      reversible: entry.reversible,
      reversed: false,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchJobActivity(uid: string, jobId: string): Promise<JobActivity[]> {
  const path = `users/${uid}/jobs/${jobId}/activity`;
  try {
    const q = query(
      collection(db, 'users', uid, 'jobs', jobId, 'activity'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: data.ownerId as string,
        jobId: data.jobId as string,
        type: data.type as string,
        fromStatus: data.fromStatus as string | undefined,
        toStatus: data.toStatus as string | undefined,
        summary: data.summary as string,
        actor: data.actor as JobActivity['actor'],
        reversible: Boolean(data.reversible),
        reversed: Boolean(data.reversed),
        createdAt: formatIsoTimestamp(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchUserEmails(uid: string): Promise<RecruitmentEmail[]> {
  const path = `users/${uid}/emails`;
  try {
    const q = query(
      collection(db, 'users', uid, 'emails'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(150),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      ...(d.data() as Omit<RecruitmentEmail, 'id'>),
      id: d.id,
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createUserEmailRecord(
  uid: string,
  input: Omit<RecruitmentEmail, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
): Promise<RecruitmentEmail> {
  const emailId = `eml_${crypto.randomUUID().slice(0, 12)}`;
  const path = `users/${uid}/emails/${emailId}`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'emails', emailId),
      stripUndefined({
        ownerId: uid,
        gmailMessageId: input.gmailMessageId?.slice(0, 200),
        gmailThreadId: input.gmailThreadId?.slice(0, 200),
        subject: input.subject.slice(0, 300),
        senderEmail: input.senderEmail.slice(0, 320),
        employerGuess: input.employerGuess?.slice(0, 180),
        receivedAt: input.receivedAt.slice(0, 64),
        bodyExcerpt: input.bodyExcerpt.slice(0, 8000),
        classification: input.classification,
        confidence: input.confidence,
        matchedJobId: input.matchedJobId || undefined,
        matchConfidence: input.matchConfidence,
        matchEvidence: input.matchEvidence?.slice(0, 500),
        statusAction: input.statusAction,
        appliedFromStatus: input.appliedFromStatus,
        appliedToStatus: input.appliedToStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    return {
      ...(input as RecruitmentEmail),
      id: emailId,
      ownerId: uid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserEmailRecord(
  uid: string,
  emailId: string,
  patch: Partial<
    Pick<
      RecruitmentEmail,
      | 'matchedJobId'
      | 'matchConfidence'
      | 'matchEvidence'
      | 'statusAction'
      | 'appliedFromStatus'
      | 'appliedToStatus'
    >
  >,
): Promise<void> {
  const path = `users/${uid}/emails/${emailId}`;
  try {
    await updateDoc(
      doc(db, 'users', uid, 'emails', emailId),
      stripUndefined({
        ...patch,
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function purgeExpiredUserEmails(
  uid: string,
  retentionDays: number,
): Promise<number> {
  const path = `users/${uid}/emails`;
  const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  try {
    const emails = await fetchUserEmails(uid);
    const expired = emails.filter((e) => {
      const ts = Date.parse(e.receivedAt);
      return !Number.isNaN(ts) && ts < cutoffMs;
    });
    if (expired.length === 0) return 0;

    const batch = writeBatch(db);
    expired.forEach((item) => {
      batch.delete(doc(db, 'users', uid, 'emails', item.id));
    });
    await batch.commit();
    return expired.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchUserAuditLogs(uid: string): Promise<AuditLog[]> {
  const path = `users/${uid}/auditLogs`;
  try {
    const q = query(
      collection(db, 'users', uid, 'auditLogs'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: data.ownerId as string,
        action: data.action as string,
        entityType: data.entityType as string,
        entityId: data.entityId as string | undefined,
        details: data.details as string,
        createdAt: formatIsoTimestamp(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteAllUserFirestoreData(uid: string): Promise<void> {
  const base = `users/${uid}`;
  try {
    // 1. Delete jobs and nested activity subcollections
    const jobsSnap = await getDocs(
      query(collection(db, 'users', uid, 'jobs'), where('ownerId', '==', uid), limit(150)),
    );
    for (const jobDoc of jobsSnap.docs) {
      const actSnap = await getDocs(
        query(
          collection(db, 'users', uid, 'jobs', jobDoc.id, 'activity'),
          where('ownerId', '==', uid),
          limit(100),
        ),
      );
      const actBatch = writeBatch(db);
      actSnap.docs.forEach((a) => actBatch.delete(a.ref));
      actBatch.delete(jobDoc.ref);
      await actBatch.commit();
    }

    // 2. Delete emails, auditLogs, resumeBlobs, searchProfiles, discoveryRuns, schedules
    for (const sub of ['emails', 'auditLogs', 'resumeBlobs', 'searchProfiles', 'discoveryRuns', 'schedules']) {
      const snap = await getDocs(
        query(collection(db, 'users', uid, sub), where('ownerId', '==', uid), limit(150)),
      );
      if (!snap.empty) {
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }

    // 3. Delete profile, preferences, and user root document
    await deleteDoc(doc(db, 'users', uid, 'profile', 'candidate')).catch(() => {});
    await deleteDoc(doc(db, 'users', uid, 'preferences', 'career')).catch(() => {});
    await deleteDoc(doc(db, 'users', uid)).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, base);
  }
}
