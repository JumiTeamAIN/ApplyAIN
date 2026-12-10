import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { AuditLog, UserAccount } from '../types/applyain';

interface SecurityPrivacyViewProps {
  account: UserAccount | null;
  auditLogs: AuditLog[];
  isDemoMode: boolean;
  isSignedIn: boolean;
  onUpdateRetentionDays: (days: number) => Promise<void>;
  onPurgeExpiredEmails: () => Promise<number>;
  onDeleteAccountAndData: () => Promise<void>;
}

export const SecurityPrivacyView: React.FC<SecurityPrivacyViewProps> = ({
  account,
  auditLogs,
  isDemoMode,
  isSignedIn,
  onUpdateRetentionDays,
  onPurgeExpiredEmails,
  onDeleteAccountAndData,
}) => {
  const [retentionDays, setRetentionDays] = useState(account?.emailRetentionDays ?? 90);
  const [savingRetention, setSavingRetention] = useState(false);
  const [purging, setPurging] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [confirmInput, setConfirmInput] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  React.useEffect(() => {
    if (account?.emailRetentionDays) {
      setRetentionDays(account.emailRetentionDays);
    }
  }, [account?.emailRetentionDays]);

  const handleSaveRetention = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRetention(true);
    setNotice('');
    setErrorMsg('');
    try {
      await onUpdateRetentionDays(retentionDays);
      setNotice(`Email retention window updated to ${retentionDays} days.`);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Failed to update retention setting.');
    } finally {
      setSavingRetention(false);
    }
  };

  const handlePurge = async () => {
    setPurging(true);
    setNotice('');
    setErrorMsg('');
    try {
      const removed = await onPurgeExpiredEmails();
      setNotice(
        removed > 0
          ? `Purged ${removed} recruitment email record${removed === 1 ? '' : 's'} older than ${retentionDays} days.`
          : `No recruitment emails exceeded the ${retentionDays}-day retention window.`,
      );
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Purge failed.');
    } finally {
      setPurging(false);
    }
  };

  const handleDeleteAll = async () => {
    if (confirmInput !== 'DELETE') return;
    setDeletingAccount(true);
    setErrorMsg('');
    try {
      await onDeleteAccountAndData();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Failed to delete account data.');
      setDeletingAccount(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Security, Privacy &amp; Data Governance
        </h2>
        <p className="text-sm text-slate-600 mt-1">
          Strict user-level data isolation, server-side AI credential isolation, configurable email retention, and complete account erasure.
        </p>
      </div>

      {notice && (
        <div className="text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="text-sm text-red-900 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          {errorMsg}
        </div>
      )}

      {/* Architecture Safeguards */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <h3 className="font-display text-base font-semibold text-slate-900">
          Active Security Safeguards
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-600 pt-1">
          <div className="border-t border-slate-200 pt-3 space-y-1">
            <div className="font-semibold text-slate-900">User-Level Firestore Isolation</div>
            <p>
              All profiles, preferences, job records, activity timelines, emails, and audit logs live strictly under your verified Firebase Auth user namespace and cannot be read or listed by other users.
            </p>
          </div>
          <div className="border-t border-slate-200 pt-3 space-y-1">
            <div className="font-semibold text-slate-900">Prompt-Injection Fencing</div>
            <p>
              Untrusted external text from job descriptions, fetched pages, and recruitment emails is sanitized and isolated inside untrusted data delimiters before Gemini evaluation.
            </p>
          </div>
          <div className="border-t border-slate-200 pt-3 space-y-1">
            <div className="font-semibold text-slate-900">Private Resume Storage</div>
            <p>
              Uploaded PDF/DOCX resumes are isolated per user ID on the server with owner token verification, automatic file replacement, and instant deletion controls.
            </p>
          </div>
          <div className="border-t border-slate-200 pt-3 space-y-1">
            <div className="font-semibold text-slate-900">Manual Application Boundary</div>
            <p>
              No autonomous form submission, credential storage for employer portals, or automated account creation runs in this release.
            </p>
          </div>
        </div>
      </section>

      {/* Email Data Retention */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900">
            Email Data Retention Policy
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Choose how many days recruitment email records are retained before manual or scheduled purge.
          </p>
        </div>

        <form onSubmit={(e) => void handleSaveRetention(e)} className="flex flex-wrap items-end gap-3">
          <label className="block text-xs font-medium text-slate-700">
            Retention window (days)
            <input
              type="number"
              min={7}
              max={365}
              disabled={isDemoMode || !isSignedIn}
              value={retentionDays}
              onChange={(e) => setRetentionDays(Math.max(7, Math.min(365, Number(e.target.value) || 30)))}
              className="mt-1 w-32 px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg block"
            />
          </label>
          <button
            type="submit"
            disabled={isDemoMode || !isSignedIn || savingRetention}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
          >
            {savingRetention ? 'Saving...' : 'Save policy'}
          </button>
          <button
            type="button"
            disabled={isDemoMode || !isSignedIn || purging}
            onClick={() => void handlePurge()}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-50"
          >
            {purging ? 'Purging...' : 'Purge expired emails now'}
          </button>
        </form>
      </section>

      {/* Audit Log Viewer */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Security &amp; Action Audit Log ({auditLogs.length})
          </h3>
        </div>
        {auditLogs.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">No audit entries recorded yet.</div>
        ) : (
          <div className="divide-y divide-slate-200">
            {auditLogs.map((log) => (
              <div key={log.id} className="px-6 py-3 flex items-start justify-between gap-4 text-xs">
                <div>
                  <span className="font-mono font-semibold text-slate-900">{log.action}</span>
                  <span className="mx-2 text-slate-300">·</span>
                  <span className="text-slate-600">{log.details}</span>
                </div>
                <span className="font-mono tabular-nums text-slate-400 shrink-0">
                  {log.createdAt.slice(0, 19).replace('T', ' ')}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Account & Complete Data Deletion */}
      <section className="bg-white border border-red-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-red-900">
              Delete Account &amp; Erase All Stored Data
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Permanently deletes your candidate profile, resume file, career preferences, job records, email classifications, and audit logs.
            </p>
          </div>
          {!confirmDeleteOpen && (
            <button
              type="button"
              disabled={isDemoMode || !isSignedIn}
              onClick={() => setConfirmDeleteOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete account &amp; data</span>
            </button>
          )}
        </div>

        {confirmDeleteOpen && (
          <div className="pt-3 border-t border-red-100 space-y-3">
            <p className="text-xs text-red-800">
              Type <code className="font-mono font-bold">DELETE</code> below to confirm permanent erasure of all your ApplyAIN data.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={confirmInput}
                onChange={(e) => setConfirmInput(e.target.value)}
                placeholder="Type DELETE"
                className="px-3 py-2 text-xs font-mono border border-red-200 rounded-lg"
              />
              <button
                type="button"
                disabled={confirmInput !== 'DELETE' || deletingAccount}
                onClick={() => void handleDeleteAll()}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-50"
              >
                {deletingAccount ? 'Deleting...' : 'Confirm permanent deletion'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteOpen(false);
                  setConfirmInput('');
                }}
                className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
