export type JobStatus =
  | 'New'
  | 'Saved'
  | 'Not interested'
  | 'Qualification conflict'
  | 'Preparing application'
  | 'Applied'
  | 'Under review'
  | 'Assessment requested'
  | 'Interview requested'
  | 'Interview scheduled'
  | 'Rejected'
  | 'Offer received'
  | 'Withdrawn'
  | 'Position closed';

export const ALL_JOB_STATUSES: JobStatus[] = [
  'New',
  'Saved',
  'Not interested',
  'Qualification conflict',
  'Preparing application',
  'Applied',
  'Under review',
  'Assessment requested',
  'Interview requested',
  'Interview scheduled',
  'Rejected',
  'Offer received',
  'Withdrawn',
  'Position closed',
];

export type PostingAvailabilityStatus = 'Active' | 'Expired' | 'Closed' | 'Unverified';

export type PreferenceClassification = 'required' | 'preferred' | 'flexible';

export type WorkArrangement = 'Remote' | 'Hybrid' | 'On-site' | 'Unspecified';

export type EducationCategory =
  | 'mandatory'
  | 'preferred'
  | 'equivalent_experience'
  | 'unspecified'
  | 'ambiguous';

export type EmailClassification =
  | 'application_confirmation'
  | 'rejection'
  | 'interview_invitation'
  | 'assessment_request'
  | 'additional_info_request'
  | 'status_update'
  | 'offer'
  | 'position_closed'
  | 'ambiguous';

export type EmailStatusAction =
  | 'auto_applied'
  | 'queued_manual_review'
  | 'approved'
  | 'dismissed'
  | 'reversed';

export type ResumeStorageProvider = 'firebase_storage' | 'firestore_blob' | 'none';

export interface UserAccount {
  uid: string;
  email: string;
  displayName?: string;
  dailyGoal: number;
  weeklyGoal: number;
  emailRetentionDays: number;
  gmailConnected: boolean;
  gmailEmail?: string;
  gmailLabel?: string;
  gmailSyncFrequencyHours?: number;
  gmailLastSyncedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EmploymentItem {
  id: string;
  company: string;
  title: string;
  startDate: string;
  endDate: string;
  current: boolean;
  location: string;
  highlights: string[];
}

export interface EducationItem {
  id: string;
  institution: string;
  degree: string;
  fieldOfStudy: string;
  graduationDate: string;
  honors?: string;
}

export interface ProjectItem {
  id: string;
  name: string;
  role: string;
  summary: string;
  technologies: string[];
}

export interface ResumeVersionItem {
  id: string;
  label: string;
  targetFocus: string;
  updatedAt: string;
}

export interface CandidateProfile {
  ownerId: string;
  fullName: string;
  headline: string;
  location: string;
  summary: string;
  resumeFileName: string;
  resumeMimeType: string;
  resumeStorageKey: string;
  resumeStorageProvider?: ResumeStorageProvider;
  resumeSizeBytes?: number;
  resumeUploadedAt: string;
  extractionStatus?: 'idle' | 'extracting' | 'completed' | 'failed';
  extractionError?: string;
  verificationStatus: 'unverified' | 'verified';
  verifiedAt: string;
  employmentHistory: EmploymentItem[];
  education: EducationItem[];
  certifications: string[];
  technicalSkills: string[];
  transferableSkills: string[];
  leadershipExperience: string[];
  accomplishments: string[];
  projects: ProjectItem[];
  resumeVersions: ResumeVersionItem[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClassifiedPreference<T> {
  classification: PreferenceClassification;
  value: T;
}

export interface CareerPreferencesMap {
  targetJobTitles: ClassifiedPreference<string[]>;
  desiredFunctions: ClassifiedPreference<string[]>;
  compensation: ClassifiedPreference<{
    minAmount: number | null;
    preferredAmount: number | null;
    currency: string;
  }>;
  geographicLocation: ClassifiedPreference<{
    cityRegion: string;
    searchRadiusMiles: number;
  }>;
  workArrangements: ClassifiedPreference<('Remote' | 'Hybrid' | 'On-site')[]>;
  relocation: ClassifiedPreference<{
    openToRelocation: boolean;
    notes: string;
  }>;
  educationCompleted: ClassifiedPreference<{
    highestLevel: string;
    fields: string[];
  }>;
  certificationsHeld: ClassifiedPreference<string[]>;
  employmentTypes: ClassifiedPreference<('Full-time' | 'Part-time' | 'Contract' | 'Advisory')[]>;
  industries: ClassifiedPreference<{
    preferred: string[];
    excluded: string[];
  }>;
  travelRestriction: ClassifiedPreference<{
    maxTravelPercent: number;
    notes: string;
  }>;
  excludedEmployers: ClassifiedPreference<string[]>;
  responsibilities: ClassifiedPreference<{
    preferred: string[];
    excluded: string[];
  }>;
  workAuthorization: ClassifiedPreference<{
    status: string;
    requiresSponsorship: boolean;
  }>;
}

export interface CareerPreferencesDoc {
  ownerId: string;
  preferences: CareerPreferencesMap;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SearchProfile {
  id: string;
  ownerId: string;
  name: string;
  enabled: boolean;
  priority: 'high' | 'medium' | 'low';
  autoDiscover: boolean;
  preferences: CareerPreferencesMap;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DiscoverySchedule {
  ownerId: string;
  enabled: boolean;
  frequency: 'daily' | 'weekdays' | 'weekly';
  preferredTime: string; // HH:mm
  timeZone: string;
  maxLeadsPerSearch: number;
  minQualificationThreshold: number;
  activeSearchProfileIds: string[];
  notificationsEnabled: boolean;
  schedulerProvisioned: boolean;
  lastRunAt?: string;
  nextRunAt?: string;
  lastRunStatus?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DiscoveryRunSummary {
  id: string;
  ownerId: string;
  trigger: 'manual' | 'find_more' | 'scheduled';
  searchProfileId?: string;
  searchProfileName?: string;
  queriesExecuted: string[];
  sourcesUsed: string[];
  discoveredCount: number;
  qualifiedCount: number;
  reviewRequiredCount: number;
  duplicateExcludedCount: number;
  restrictionExcludedCount: number;
  expiredCount: number;
  sourceFailureCount: number;
  createdAt: string;
}

export interface EducationAnalysis {
  category: EducationCategory;
  requirementSummary: string;
  candidateMeets: boolean;
  rationale: string;
}

export interface AlternativeCareerSuggestion {
  roleTitle: string;
  fitReason: string;
  bridgeSkills: string[];
}

export interface QualificationAnalysis {
  score: number;
  eligible: boolean;
  eligibilityStatus?: 'confirmed' | 'potential' | 'conflict';
  reasons: string[];
  matchingSkills: string[];
  transferableExperience: string[];
  missingQualifications: string[];
  mandatoryConflicts: string[];
  potentialConcerns?: string[];
  evidenceQuotes?: string[];
  educationAnalysis: EducationAnalysis;
  recommendedResumeVersion: string;
  alternativeCareers: AlternativeCareerSuggestion[];
  manualOverrideScore: number | null;
  manualOverrideNote: string;
  analyzedAt: string;
}

export interface JobRecord {
  id: string;
  ownerId: string;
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
  isDuplicate: boolean;
  duplicateOfJobId?: string;
  isRepost?: boolean;
  repostedFromJobId?: string;
  isExpired: boolean;
  status: JobStatus;
  searchProfileId?: string;
  searchProfileName?: string;
  appliedAt?: string;
  resumeVersionUsed?: string;
  recruiterName?: string;
  recruiterEmail?: string;
  hiringManager?: string;
  archived?: boolean;
  notes?: string;
  qualificationAnalysis?: QualificationAnalysis;
  isDemo?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface JobActivity {
  id: string;
  ownerId: string;
  jobId: string;
  type: string;
  fromStatus?: string;
  toStatus?: string;
  summary: string;
  actor: 'user' | 'email_automation' | 'ai_engine' | 'discovery_engine';
  reversible: boolean;
  reversed: boolean;
  createdAt: string;
}

export interface RecruitmentEmail {
  id: string;
  ownerId: string;
  gmailMessageId?: string;
  gmailThreadId?: string;
  subject: string;
  senderEmail: string;
  employerGuess?: string;
  receivedAt: string;
  bodyExcerpt: string;
  classification: EmailClassification;
  confidence: number;
  matchedJobId?: string;
  matchConfidence: number;
  matchEvidence?: string;
  statusAction: EmailStatusAction;
  appliedFromStatus?: string;
  appliedToStatus?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  ownerId: string;
  action: string;
  entityType: string;
  entityId?: string;
  details: string;
  createdAt: string;
}

export interface AIModelDefinition {
  id: string;
  displayName: string;
  tier: 'flash-lite' | 'flash' | 'pro';
  supportsPdf: boolean;
  supportsStructuredJson: boolean;
  supportsGoogleSearch: boolean;
  inputCostPer1MTokensUsd: number;
  outputCostPer1MTokensUsd: number;
  validated?: boolean;
}

export interface AIModelConfig {
  autoSelect: boolean;
  primaryRoutineModel: string;
  primaryReasoningModel: string;
  fallbackChain: string[];
  updatedAt: string;
  updatedBy: string;
}

export interface AITelemetrySummary {
  totalRequests: number;
  successCount: number;
  failureCount: number;
  fallbackCount: number;
  avgLatencyMs: number;
  totalPromptTokens: number;
  totalOutputTokens: number;
  estimatedCostUsd: number;
  recentEvents: Array<{
    id: string;
    taskType: string;
    modelRequested: string;
    modelUsed: string;
    success: boolean;
    fallbackUsed: boolean;
    latencyMs: number;
    statusCode?: number;
    totalTokens: number;
    estimatedCostUsd: number;
    timestamp: string;
  }>;
}

export type WorkspaceSection =
  | 'advisor'
  | 'dashboard'
  | 'profile'
  | 'preferences'
  | 'discovery'
  | 'tracker'
  | 'emails'
  | 'analytics'
  | 'security'
  | 'owner';
