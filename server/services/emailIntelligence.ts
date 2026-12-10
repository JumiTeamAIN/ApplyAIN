import {
  generateStructuredJson,
  ThinkingLevel,
  Type,
  wrapUntrustedBlock,
} from './geminiClient.ts';
import type {
  EmailClassification,
  JobRecord,
  JobStatus,
} from '../../src/types/applyain.ts';

export interface EmailProviderBlueprint {
  providerId: 'gmail';
  displayName: string;
  requiredReadonlyScope: string;
  connected: boolean;
  note: string;
}

export const GMAIL_INTEGRATION_BLUEPRINT: EmailProviderBlueprint = {
  providerId: 'gmail',
  displayName: 'Gmail Recruitment Inbox (Read-Only Future Integration)',
  requiredReadonlyScope: 'https://www.googleapis.com/auth/gmail.readonly',
  connected: false,
  note: 'Gmail OAuth is intentionally disconnected until explicit user authorization is completed. Use Manual / Sample Email Classification below to evaluate messages securely.',
};

export interface EmailAnalysisResult {
  classification: EmailClassification;
  confidence: number;
  employerGuess: string;
  matchedJobId: string;
  matchConfidence: number;
  matchEvidence: string;
  recommendedStatus: JobStatus | null;
  shouldAutoApply: boolean;
}

const EMAIL_ANALYSIS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    classification: { type: Type.STRING },
    confidence: { type: Type.NUMBER },
    employerGuess: { type: Type.STRING },
    matchedJobId: { type: Type.STRING },
    matchConfidence: { type: Type.NUMBER },
    matchEvidence: { type: Type.STRING },
  },
  required: [
    'classification',
    'confidence',
    'employerGuess',
    'matchedJobId',
    'matchConfidence',
    'matchEvidence',
  ],
};

interface RawEmailAnalysis {
  classification: string;
  confidence: number;
  employerGuess: string;
  matchedJobId: string;
  matchConfidence: number;
  matchEvidence: string;
}

const CLASSIFICATION_TO_STATUS: Record<EmailClassification, JobStatus | null> = {
  application_confirmation: 'Applied',
  rejection: 'Rejected',
  interview_invitation: 'Interview requested',
  assessment_request: 'Assessment requested',
  additional_info_request: 'Under review',
  offer: 'Offer received',
  position_closed: 'Position closed',
  ambiguous: null,
};

function normalizeClassification(raw: string): EmailClassification {
  const allowed: EmailClassification[] = [
    'application_confirmation',
    'rejection',
    'interview_invitation',
    'assessment_request',
    'additional_info_request',
    'offer',
    'position_closed',
    'ambiguous',
  ];
  return allowed.includes(raw as EmailClassification)
    ? (raw as EmailClassification)
    : 'ambiguous';
}

export async function classifyAndMatchEmail(options: {
  subject: string;
  senderEmail: string;
  bodyText: string;
  jobs: Pick<JobRecord, 'id' | 'employer' | 'title' | 'requisitionId' | 'status'>[];
}): Promise<EmailAnalysisResult> {
  const candidateJobs = options.jobs.slice(0, 60).map((j) => ({
    id: j.id,
    employer: j.employer,
    title: j.title,
    requisitionId: j.requisitionId || '',
    currentStatus: j.status,
  }));

  const raw = await generateStructuredJson<RawEmailAnalysis>({
    systemInstruction: `You are ApplyAIN's Recruitment Email Intelligence classifier.
Classify the recruitment email strictly into one of:
- "application_confirmation"
- "rejection"
- "interview_invitation"
- "assessment_request"
- "additional_info_request"
- "offer"
- "position_closed"
- "ambiguous"

Match the email against the candidate's tracked jobs list using employer name, sender domain, job title, and requisition ID.
CONFIDENCE RULES:
1. Return confidence (0.0 to 1.0) for the classification.
2. Return matchConfidence (0.0 to 1.0) and matchedJobId ("" if no reliable match).
3. If classification is uncertain, generic newsletter, or missing clear job evidence, lower confidence (< 0.75) or classify as "ambiguous".
4. Explain exact matching evidence briefly in matchEvidence.`,
    contents: `SENDER: ${wrapUntrustedBlock('sender', options.senderEmail, 320)}
SUBJECT: ${wrapUntrustedBlock('subject', options.subject, 300)}
BODY:
${wrapUntrustedBlock('email_body', options.bodyText, 8000)}

TRACKED JOBS:
${JSON.stringify(candidateJobs)}`,
    responseSchema: EMAIL_ANALYSIS_SCHEMA,
    thinkingLevel: ThinkingLevel.LOW,
  });

  const classification = normalizeClassification(raw.classification);
  const confidence = Math.max(0, Math.min(1, Number(raw.confidence) || 0));
  const matchedJob = options.jobs.find((j) => j.id === raw.matchedJobId);
  const matchConfidence = matchedJob
    ? Math.max(0, Math.min(1, Number(raw.matchConfidence) || 0))
    : 0;
  const recommendedStatus = CLASSIFICATION_TO_STATUS[classification];

  // Auto-apply ONLY when both classification and job match are highly reliable (>= 0.85)
  const shouldAutoApply =
    classification !== 'ambiguous' &&
    Boolean(matchedJob) &&
    Boolean(recommendedStatus) &&
    confidence >= 0.85 &&
    matchConfidence >= 0.85;

  return {
    classification,
    confidence,
    employerGuess: (raw.employerGuess || matchedJob?.employer || 'Unknown').slice(0, 180),
    matchedJobId: matchedJob ? matchedJob.id : '',
    matchConfidence,
    matchEvidence: (raw.matchEvidence || 'No definitive match evidence found.').slice(0, 500),
    recommendedStatus,
    shouldAutoApply,
  };
}
