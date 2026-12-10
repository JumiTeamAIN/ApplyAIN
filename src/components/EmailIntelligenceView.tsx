import React, { useState } from 'react';
import { Check, Mail, RefreshCw, RotateCcw, Unplug, X } from 'lucide-react';
import { apiPostJson } from '../lib/apiClient';
import {
  clearGmailAccessToken,
  connectGmailReadonly,
  getGmailAccessToken,
} from '../lib/firebase';
import type {
  EmailClassification,
  JobRecord,
  JobStatus,
  RecruitmentEmail,
  UserAccount,
} from '../types/applyain';

interface EmailIntelligenceViewProps {
  emails: RecruitmentEmail[];
  jobs: JobRecord[];
  account: UserAccount | null;
  isDemoMode: boolean;
  isSignedIn: boolean;
  onUpdateGmailSettings: (patch: {
    gmailConnected?: boolean;
    gmailEmail?: string;
    gmailLabel?: string;
    gmailSyncFrequencyHours?: number;
    gmailLastSyncedAt?: string;
  }) => Promise<void>;
  onRecordAnalyzedEmail: (payload: {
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
  status_update: 'Status Update',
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
  status_update: 'Under review',
  offer: 'Offer received',
  position_closed: 'Position closed',
  ambiguous: 'Under review',
};

export const EmailIntelligenceView: React.FC<EmailIntelligenceViewProps> = ({
  emails,
  jobs,
  account,
  isDemoMode,
  isSignedIn,
  onUpdateGmailSettings,
  onRecordAnalyzedEmail,
  onApproveQueuedEmail,
  onDismissQueuedEmail,
  onReverseAutomatedEmail,
}) => {
  const [subject, setSubject] = useState('');
  const [senderEmail, setSenderEmail] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [analyzing, setAnalyzing] = useState(false);

  const [connectingGmail, setConnectingGmail] = useState(false);
  const [syncingGmail, setSyncingGmail] = useState(false);
  const [availableLabels, setAvailableLabels] = useState<string[]>([
    'INBOX',
    'ALL',
    'IMPORTANT',
  ]);
  const [selectedLabel, setSelectedLabel] = useState(account?.gmailLabel || 'INBOX');
  const [syncFrequencyHours, setSyncFrequencyHours] = useState(
    account?.gmailSyncFrequencyHours ?? 24,
  );

  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');
  const [queueJobOverrides, setQueueJobOverrides] = useState<Record<string, string>>({});

  React.useEffect(() => {
    if (account?.gmailLabel) setSelectedLabel(account.gmailLabel);
    if (account?.gmailSyncFrequencyHours) setSyncFrequencyHours(account.gmailSyncFrequencyHours);
  }, [account?.gmailLabel, account?.gmailSyncFrequencyHours]);

  const manualReviewQueue = emails.filter((e) => e.statusAction === 'queued_manual_review');
  const processedEmails = emails.filter((e) => e.statusAction !== 'queued_manual_review');

  const handleConnectGmail = async () => {
    if (isDemoMode || !isSignedIn) {
      setErrorMsg('Switch to Live Workspace and sign in first to connect Gmail.');
      return;
    }
    setConnectingGmail(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const res = await connectGmailReadonly();
      await onUpdateGmailSettings({
        gmailConnected: true,
        gmailEmail: res.email,
        gmailLabel: selectedLabel,
        gmailSyncFrequencyHours: syncFrequencyHours,
      });
      setNoticeMsg(
        `Connected read-only Gmail access for ${res.email || 'your Google account'}. Click "Sync Gmail Now" to scan for new recruitment messages.`,
      );
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Could not authorize read-only Gmail access.',
      );
    } finally {
      setConnectingGmail(false);
    }
  };

  const handleDisconnectGmail = async () => {
    if (isDemoMode || !isSignedIn) return;
    clearGmailAccessToken();
    await onUpdateGmailSettings({ gmailConnected: false, gmailEmail: '' });
    setNoticeMsg('Disconnected Gmail integration and cleared active session token.');
  };

  const handleSaveGmailPrefs = async (label: string, freq: number) => {
    setSelectedLabel(label);
    setSyncFrequencyHours(freq);
    if (!isDemoMode && isSignedIn) {
      await onUpdateGmailSettings({ gmailLabel: label, gmailSyncFrequencyHours: freq });
    }
  };

  const handleSyncGmailNow = async () => {
    if (isDemoMode || !isSignedIn) {
      setErrorMsg('Sign in and switch to Live Workspace to synchronize Gmail.');
      return;
    }

    setSyncingGmail(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      let token = getGmailAccessToken();
      if (!token) {
        const authRes = await connectGmailReadonly();
        token = authRes.accessToken;
        if (!account?.gmailConnected) {
          await onUpdateGmailSettings({
            gmailConnected: true,
            gmailEmail: authRes.email,
          });
        }
      }

      const existingMessageIds = emails
        .map((e) => e.gmailMessageId)
        .filter((id): id is string => Boolean(id));

      const syncRes = await apiPostJson<{
        connectedEmail: string;
        labels: string[];
        scannedCount: number;
        skippedDuplicateCount: number;
        processedCount: number;
        results: Array<{
          message: {
            gmailMessageId: string;
            gmailThreadId: string;
            subject: string;
            senderEmail: string;
            receivedAt: string;
            bodyExcerpt: string;
          };
          analysis: {
            classification: EmailClassification;
            confidence: number;
            employerGuess: string;
            matchedJobId: string;
            matchConfidence: number;
            matchEvidence: string;
            recommendedStatus: JobStatus | null;
            shouldAutoApply: boolean;
          };
        }>;
      }>(
        '/api/gmail/sync',
        {
          labelName: selectedLabel,
          existingMessageIds,
          jobs,
          maxResults: 12,
        },
        { 'x-gmail-access-token': token },
      );

      if (syncRes.labels?.length > 0) {
        setAvailableLabels(['INBOX', 'ALL', ...syncRes.labels.filter((l) => l !== 'INBOX')]);
      }

      for (const item of syncRes.results) {
        await onRecordAnalyzedEmail({
          gmailMessageId: item.message.gmailMessageId,
          gmailThreadId: item.message.gmailThreadId,
          receivedAt: item.message.receivedAt,
          subject: item.message.subject,
          senderEmail: item.message.senderEmail,
          bodyExcerpt: item.message.bodyExcerpt,
          ...item.analysis,
        });
      }

      const syncedAt = new Date().toISOString();
      await onUpdateGmailSettings({
        gmailConnected: true,
        gmailEmail: syncRes.connectedEmail || account?.gmailEmail,
        gmailLastSyncedAt: syncedAt,
      });

      setNoticeMsg(
        `Gmail sync complete: scanned ${syncRes.scannedCount} messages, skipped ${syncRes.skippedDuplicateCount} already processed, classified ${syncRes.processedCount} new updates.`,
      );
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Gmail synchronization failed.');
    } finally {
      setSyncingGmail(false);
    }
  };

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
          Connect your Gmail inbox with read-only permission to monitor interview invitations and employer responses, or paste messages manually. Every automated change is reversible.
        </p>
      </div>

      {/* Real Authorized Gmail Integration Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Mail className="w-4 h-4 text-blue-600" />
              <span>Authorized Gmail Recruitment Inbox (Read-Only)</span>
            </div>
            <p className="text-xs text-slate-600">
              Status:{' '}
              <span
                className={`font-semibold ${
                  account?.gmailConnected ? 'text-emerald-700' : 'text-slate-900'
                }`}
              >
                {account?.gmailConnected
                  ? `Connected${account.gmailEmail ? ` (${account.gmailEmail})` : ''}`
                  : 'Not Connected'}
              </span>
              {account?.gmailLastSyncedAt && (
                <>
                  {' · '}
                  <span className="font-mono tabular-nums text-slate-500">
                    Last synced {account.gmailLastSyncedAt.slice(0, 16).replace('T', ' ')} UTC
                  </span>
                </>
              )}
              . ApplyAIN uses least-privilege read access and never sends, modifies, or deletes emails.
            </p>
          </div>

          {!isDemoMode && isSignedIn && (
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {!account?.gmailConnected ? (
                <button
                  type="button"
                  disabled={connectingGmail}
                  onClick={() => void handleConnectGmail()}
                  className="inline-flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 shadow-xs disabled:opacity-50 whitespace-nowrap"
                >
                  <svg className="w-4 h-4" viewBox="0 0 48 48" aria-hidden="true">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  </svg>
                  <span>{connectingGmail ? 'Authorizing...' : 'Connect Gmail with Google'}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={syncingGmail}
                    onClick={() => void handleSyncGmailNow()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingGmail ? 'animate-spin' : ''}`} />
                    <span>{syncingGmail ? 'Syncing Inbox...' : 'Sync Gmail Now'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDisconnectGmail()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 whitespace-nowrap"
                  >
                    <Unplug className="w-3.5 h-3.5" />
                    <span>Disconnect</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Monitoring Settings */}
        <div className="pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <label className="block font-medium text-slate-700">
            Gmail Label / Folder Scope
            <select
              value={selectedLabel}
              disabled={isDemoMode || !isSignedIn}
              onChange={(e) => void handleSaveGmailPrefs(e.target.value, syncFrequencyHours)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {availableLabels.map((lbl) => (
                <option key={lbl} value={lbl}>
                  {lbl === 'ALL' ? 'All Mail' : lbl}
                </option>
              ))}
            </select>
          </label>
          <label className="block font-medium text-slate-700">
            Preferred Monitoring Frequency
            <select
              value={syncFrequencyHours}
              disabled={isDemoMode || !isSignedIn}
              onChange={(e) => void handleSaveGmailPrefs(selectedLabel, Number(e.target.value))}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value={1}>Hourly (on session sync)</option>
              <option value={6}>Every 6 hours</option>
              <option value={12}>Every 12 hours</option>
              <option value={24}>Daily</option>
            </select>
          </label>
        </div>
      </section>

      {/* Analyze Recruitment Email Form */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900">
            Manual Email Classification &amp; Matching
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Automatic status updates occur only when both message classification and job matching confidence reach 85%+. Ambiguous multi-role matches at the same employer route to the Manual Review Queue.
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
                        <span>Approve &amp; set &ldquo;{proposedStatus}&rdquo;</span>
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
                <div
                  key={email.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
                >
                  <div className="space-y-1">
                    <div className="font-semibold text-sm text-slate-900">{email.subject}</div>
                    <div className="text-slate-600">
                      {CLASSIFICATION_LABELS[email.classification]} ({Math.round(email.confidence * 100)}%) ·{' '}
                      {linkedJob
                        ? `${linkedJob.employer} — ${linkedJob.title}`
                        : email.employerGuess || 'Unlinked'}
                    </div>
                    <div className="text-slate-500">
                      Action:{' '}
                      <span className="font-medium text-slate-700">
                        {email.statusAction.replace('_', ' ')}
                      </span>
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
