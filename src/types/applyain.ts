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

export type PreferenceClassification = 'required' | 'preferred' | 'flexible';

export type WorkArrangement = 'Remote' | 'Hybrid' | 'On-site' | 'Unspecified';

export type EducationCategory =
  | 'mandatory'
  | 'preferred'
  | 'equivalent_experience'
  | 'unspecified';

export type EmailClassification =
  | 'application_confirmation'
  | 'rejection'
  | 'interview_invitation'
  | 'assessment_request'
  | 'additional_info_request'
  | 'offer'
  | 'position_closed'
  | 'ambiguous';

export type EmailStatusAction =
  | 'auto_applied'
  | 'queued_manual_review'
  | 'approved'
  | 'dismissed'
  | 'reversed';

export interface UserAccount {
  uid: string;
  email: string;
  displayName?: string;
  dailyGoal: number;
  weeklyGoal: number;
  emailRetentionDays: number;
  gmailConnected: boolean;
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
  resumeUploadedAt: string;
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
  reasons: string[];
  matchingSkills: string[];
  transferableExperience: string[];
  missingQualifications: string[];
  mandatoryConflicts: string[];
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
  salaryDisclosed: boolean;
  salaryMin?: number;
  salaryMax?: number;
  salaryCurrency?: string;
  description: string;
  requiredQualifications: string[];
  preferredQualifications: string[];
  educationRequirements: string;
  educationCategory: EducationCategory;
  applicationUrl: string;
  originalSource: string;
  requisitionId?: string;
  dateDiscovered: string;
  dateLastVerified: string;
  isDuplicate: boolean;
  duplicateOfJobId?: string;
  isExpired: boolean;
  status: JobStatus;
  appliedAt?: string;
  resumeVersionUsed?: string;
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
  actor: 'user' | 'email_automation' | 'ai_engine';
  reversible: boolean;
  reversed: boolean;
  createdAt: string;
}

export interface RecruitmentEmail {
  id: string;
  ownerId: string;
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

export type WorkspaceSection =
  | 'dashboard'
  | 'profile'
  | 'preferences'
  | 'discovery'
  | 'tracker'
  | 'emails'
  | 'analytics'
  | 'security';
