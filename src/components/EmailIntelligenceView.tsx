import React, { useState } from 'react';
import { Check, Mail, RotateCcw, X } from 'lucide-react';
import { apiPostJson } from '../lib/apiClient';
import type {
  EmailClassification,
  JobRecord,
  JobStatus,
  RecruitmentEmail,
} from '../types/applyain';

interface EmailIntelligenceViewProps {
  emails: RecruitmentEmail[];
  jobs: JobRecord[];
  gmailConnected: boolean;
  isDemoMode: boolean;
  isSignedIn: boolean;
  onRecordAnalyzedEmail: (payload: {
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
  }) => Promise<void>;
  onApproveQueuedEmail: (email: RecruitmentEmail, jobId: string, toStatus: JobStatus) => Promise<void>;
  onDismissQueuedEmail: (email: RecruitmentEmail) => Promise<void>;
  onReverseAutomatedEmail: (email: RecruitmentEmail) => Promise<void>;
}

const CLASSIFICATION_LABELS: Record<EmailClassification, string> = {
  application_confirmation: 'Application Confirmation',
  rejection: 'Rejection',
  interview_invitation: 'Interview Invitation',
  assessment_request: 'Assessment Request',
  additional_info_request: 'Additional Info Request',
  offer: 'Offer',
  position_closed: 'Position Closure',
  ambiguous: 'Ambiguous / General',
};

const CLASSIFICATION_DEFAULT_STATUS: Record<EmailClassification, JobStatus> = {
  application_confirmation: 'Applied',
  rejection: 'Rejected',
  interview_invitation: 'Interview requested',
  assessment_request: 'Assessment requested',
  additional_info_request: 'Under review',
  offer: 'Offer received',
  position_closed: 'Position closed',
  ambiguous: 'Under review',
};

export const EmailIntelligenceView: React.FC<EmailIntelligenceViewProps> = ({
  emails,
  jobs,
  gmailConnected,
  isDemoMode,
  isSignedIn,
  onRecordAnalyzedEmail,
  onApproveQueuedEmail,
  onDismissQueuedEmail,
  onReverseAutomatedEmail,
}) => {
  const [subject, setSubject] = useState('');
  const [senderEmail, setSenderEmail] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  // Local manual selection state per queued item
  const [queueJobOverrides, setQueueJobOverrides] = useState<Record<string, string>>({});

  const manualReviewQueue = emails.filter((e) => e.statusAction === 'queued_manual_review');
  const processedEmails = emails.filter((e) => e.statusAction !== 'queued_manual_review');

  const handleClassifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode || !isSignedIn) {
      setErrorMsg('Switch to Live Workspace and sign in with Google to classify recruitment emails.');
      return;
    }

    setAnalyzing(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const res = await apiPostJson<{
        result: {
          classification: EmailClassification;
          confidence: number;
          employerGuess: string;
          matchedJobId: string;
          matchConfidence: number;
          matchEvidence: string;
          recommendedStatus: JobStatus | null;
          shouldAutoApply: boolean;
        };
      }>('/api/ai/classify-email', {
        subject,
        senderEmail,
        bodyText,
        jobs,
      });

      await onRecordAnalyzedEmail({
        subject,
        senderEmail,
        bodyExcerpt: bodyText.slice(0, 8000),
        ...res.result,
      });

      setSubject('');
      setSenderEmail('');
      setBodyText('');
      setNoticeMsg(
        res.result.shouldAutoApply
          ? `Classified as ${CLASSIFICATION_LABELS[res.result.classification]} and automatically updated matched job status (reversible).`
          : 'Classified with low match or intent confidence — placed into Manual Review Queue.',
      );
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Email analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Recruitment Email Intelligence
        </h2>
        <p className="text-sm text-slate-600 mt-1">
          Classify recruitment correspondence, match messages to tracked jobs, and preserve an auditable, reversible status history.
        </p>
      </div>

      {/* Future Gmail OAuth Architecture Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Mail className="w-4 h-4 text-slate-500" />
            <span>Authorized Gmail Integration Architecture</span>
          </div>
          <p className="text-xs text-slate-600 max-w-2xl">
            Connection status:{' '}
            <span className="font-semibold text-slate-900">
              {gmailConnected ? 'Connected' : 'Not Connected (Awaiting Future OAuth Setup)'}
            </span>
            . ApplyAIN requests zero Gmail permissions until you explicitly complete authorization using least-privilege read-only access.
          </p>
        </div>
        <span className="text-xs font-mono text-slate-500 shrink-0">
          Scope planned: gmail.readonly
        </span>
      </section>

      {/* Analyze Recruitment Email Form */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900">
            Classify &amp; Match Recruitment Message
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Automatic status updates occur only when both message classification and job matching confidence reach 85%+. Lower-confidence items route to the manual review queue.
          </p>
        </div>

        <form onSubmit={(e) => void handleClassifyEmail(e)} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="email"
              required
              placeholder="Sender email (e.g. talent@employer.com)"
              value={senderEmail}
              onChange={(e) => setSenderEmail(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              required
              placeholder="Email subject line"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <textarea
            rows={4}
            required
            placeholder="Paste recruitment email body excerpt..."
            value={bodyText}
            onChange={(e) => setBodyText(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
          <button
            type="submit"
            disabled={analyzing}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
          >
            {analyzing ? 'Classifying & matching...' : 'Classify & Match Email'}
          </button>
        </form>

        {errorMsg && (
          <div className="text-xs text-red-900 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {errorMsg}
          </div>
        )}
        {noticeMsg && (
          <div className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            {noticeMsg}
          </div>
        )}
      </section>

      {/* Manual Review Queue */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Manual Review Queue ({manualReviewQueue.length})
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Ambiguous messages or uncertain job matches held for your confirmation before changing any application status.
          </p>
        </div>

        {manualReviewQueue.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">
            No ambiguous recruitment emails awaiting manual review.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {manualReviewQueue.map((email) => {
              const chosenJobId = queueJobOverrides[email.id] ?? email.matchedJobId ?? jobs[0]?.id ?? '';
              const proposedStatus = CLASSIFICATION_DEFAULT_STATUS[email.classification];
              return (
                <div key={email.id} className="p-6 space-y-3">
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                    <div>
                      <div className="font-semibold text-sm text-slate-900">{email.subject}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        From: {email.senderEmail} · Classified:{' '}
                        <span className="font-medium text-slate-700">
                          {CLASSIFICATION_LABELS[email.classification]}
                        </span>{' '}
                        ({Math.round(email.confidence * 100)}%) · Match confidence:{' '}
                        {Math.round(email.matchConfidence * 100)}%
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-xs text-slate-400">
                      {email.receivedAt.slice(0, 10)}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600">{email.bodyExcerpt}</p>
                  {email.matchEvidence && (
                    <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      Evidence: {email.matchEvidence}
                    </div>
                  )}

                  {!isDemoMode && isSignedIn && jobs.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <select
                        value={chosenJobId}
                        onChange={(e) =>
                          setQueueJobOverrides((prev) => ({
                            ...prev,
                            [email.id]: e.target.value,
                          }))
                        }
                        className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        {jobs.map((j) => (
                          <option key={j.id} value={j.id}>
                            {j.employer} — {j.title} ({j.status})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!chosenJobId}
                        onClick={() =>
                          void onApproveQueuedEmail(email, chosenJobId, proposedStatus)
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Approve &amp; set "{proposedStatus}"</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDismissQueuedEmail(email)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 whitespace-nowrap"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Dismiss</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Automated & Processed Audit History */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Email Classification &amp; Status Audit History ({processedEmails.length})
          </h3>
        </div>
        {processedEmails.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">No processed email history yet.</div>
        ) : (
          <div className="divide-y divide-slate-200">
            {processedEmails.map((email) => {
              const linkedJob = jobs.find((j) => j.id === email.matchedJobId);
              return (
                <div key={email.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                  <div className="space-y-1">
                    <div className="font-semibold text-sm text-slate-900">{email.subject}</div>
                    <div className="text-slate-600">
                      {CLASSIFICATION_LABELS[email.classification]} ({Math.round(email.confidence * 100)}%) ·{' '}
                      {linkedJob ? `${linkedJob.employer} — ${linkedJob.title}` : email.employerGuess || 'Unlinked'}
                    </div>
                    <div className="text-slate-500">
                      Action: <span className="font-medium text-slate-700">{email.statusAction.replace('_', ' ')}</span>
                      {email.appliedFromStatus && email.appliedToStatus
                        ? ` (${email.appliedFromStatus} → ${email.appliedToStatus})`
                        : ''}
                    </div>
                  </div>
                  {email.statusAction === 'auto_applied' && !isDemoMode && isSignedIn && (
                    <button
                      type="button"
                      onClick={() => void onReverseAutomatedEmail(email)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reverse status change</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
