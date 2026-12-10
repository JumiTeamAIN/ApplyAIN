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
  displayName: 'Gmail Recruitment Inbox (Read-Only OAuth)',
  requiredReadonlyScope: 'https://www.googleapis.com/auth/gmail.readonly',
  connected: false,
  note: 'Uses least-privilege gmail.readonly OAuth scope. Never sends, deletes, archives, or modifies messages.',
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
  status_update: 'Under review',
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
    'status_update',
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
  receivedAt?: string;
  jobs: Pick<JobRecord, 'id' | 'employer' | 'title' | 'requisitionId' | 'status' | 'appliedAt'>[];
}): Promise<EmailAnalysisResult> {
  const candidateJobs = options.jobs.slice(0, 60).map((j) => ({
    id: j.id,
    employer: j.employer,
    title: j.title,
    requisitionId: j.requisitionId || '',
    currentStatus: j.status,
    appliedAt: j.appliedAt || '',
  }));

  const raw = await generateStructuredJson<RawEmailAnalysis>({
    taskType: 'email_classification',
    systemInstruction: `You are ApplyAIN's Recruitment Email Intelligence classifier.
Classify the recruitment email strictly into one of:
- "application_confirmation"
- "rejection"
- "interview_invitation"
- "assessment_request"
- "additional_info_request"
- "status_update"
- "offer"
- "position_closed"
- "ambiguous"

Match the email against the candidate's tracked jobs list using employer name, sender domain, job title, requisition ID, and application timing.
CRITICAL ANTI-GUESSING RULES:
1. Return confidence (0.0 to 1.0) for the classification.
2. Return matchConfidence (0.0 to 1.0) and matchedJobId ("" if uncertain).
3. If the employer has MULTIPLE open/applied jobs in TRACKED JOBS and the email does not clearly identify which position or requisition ID it refers to, you MUST set matchConfidence <= 0.55 and explain the ambiguity in matchEvidence. NEVER guess between multiple applications at the same employer.
4. If classification is uncertain, promotional, or non-recruitment, classify as "ambiguous" with confidence < 0.7.`,
    contents: `SENDER: ${wrapUntrustedBlock('sender', options.senderEmail, 320)}
RECEIVED AT: ${options.receivedAt || 'Recent'}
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

export interface FetchedGmailMessage {
  gmailMessageId: string;
  gmailThreadId: string;
  subject: string;
  senderEmail: string;
  receivedAt: string;
  bodyExcerpt: string;
}

function decodeBase64Url(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(padded, 'base64').toString('utf-8');
}

function extractGmailBody(payload: {
  mimeType?: string;
  body?: { data?: string };
  parts?: Array<{ mimeType?: string; body?: { data?: string }; parts?: unknown[] }>;
}): string {
  if (payload.body?.data && payload.mimeType === 'text/plain') {
    return decodeBase64Url(payload.body.data);
  }
  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      if (part.mimeType === 'text/plain' && part.body?.data) {
        return decodeBase64Url(part.body.data);
      }
    }
    for (const part of payload.parts) {
      if (part.body?.data) {
        return decodeBase64Url(part.body.data).replace(/<[^>]+>/g, ' ');
      }
    }
  }
  if (payload.body?.data) {
    return decodeBase64Url(payload.body.data).replace(/<[^>]+>/g, ' ');
  }
  return '';
}

export async function fetchGmailRecruitmentMessages(options: {
  gmailAccessToken: string;
  labelName?: string;
  maxResults?: number;
}): Promise<{ connectedEmail: string; messages: FetchedGmailMessage[]; labels: string[] }> {
  const headers = { Authorization: `Bearer ${options.gmailAccessToken}` };

  // 1. Verify profile & labels
  const profileRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
    headers,
  });
  if (!profileRes.ok) {
    throw new Error(
      `Gmail authorization expired or missing read permission (HTTP ${profileRes.status}). Reconnect Gmail to synchronize.`,
    );
  }
  const profileData = (await profileRes.json()) as { emailAddress?: string };

  const labelsRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/labels', {
    headers,
  });
  const labelsData = labelsRes.ok
    ? ((await labelsRes.json()) as { labels?: Array<{ id: string; name: string }> })
    : { labels: [] };
  const labels = (labelsData.labels || []).map((l) => l.name);

  let labelIdParam = '';
  if (options.labelName && options.labelName !== 'ALL') {
    const matched = (labelsData.labels || []).find(
      (l) => l.name.toLowerCase() === options.labelName!.toLowerCase(),
    );
    if (matched) {
      labelIdParam = `&labelIds=${encodeURIComponent(matched.id)}`;
    }
  }

  const queryTerm = encodeURIComponent(
    '(application OR interview OR assessment OR recruiting OR candidate OR offer OR thank you for applying)',
  );
  const maxRes = Math.min(20, Math.max(1, options.maxResults || 12));

  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxRes}&q=${queryTerm}${labelIdParam}`,
    { headers },
  );
  if (!listRes.ok) {
    throw new Error(`Could not list Gmail messages (HTTP ${listRes.status}).`);
  }
  const listData = (await listRes.json()) as {
    messages?: Array<{ id: string; threadId: string }>;
  };

  const messages: FetchedGmailMessage[] = [];
  for (const stub of (listData.messages || []).slice(0, maxRes)) {
    const msgRes = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(stub.id)}?format=full`,
      { headers },
    );
    if (!msgRes.ok) continue;

    const msgData = (await msgRes.json()) as {
      id: string;
      threadId: string;
      internalDate?: string;
      snippet?: string;
      payload?: {
        headers?: Array<{ name: string; value: string }>;
        mimeType?: string;
        body?: { data?: string };
        parts?: Array<{ mimeType?: string; body?: { data?: string } }>;
      };
    };

    const hdrs = msgData.payload?.headers || [];
    const getHeader = (name: string) =>
      hdrs.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

    const subject = getHeader('Subject') || '(No Subject)';
    const senderEmail = getHeader('From') || 'unknown@sender.invalid';
    const rawBody = msgData.payload ? extractGmailBody(msgData.payload) : '';
    const bodyExcerpt = (rawBody || msgData.snippet || '').replace(/\s+/g, ' ').trim().slice(0, 8000);
    const receivedAt = msgData.internalDate
      ? new Date(Number(msgData.internalDate)).toISOString()
      : new Date().toISOString();

    messages.push({
      gmailMessageId: msgData.id,
      gmailThreadId: msgData.threadId,
      subject: subject.slice(0, 300),
      senderEmail: senderEmail.slice(0, 320),
      receivedAt,
      bodyExcerpt,
    });
  }

  return {
    connectedEmail: profileData.emailAddress || '',
    messages,
    labels,
  };
}
