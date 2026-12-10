import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiDelete, apiDownloadResume, apiExtractResume } from '../lib/apiClient';
import {
  deletePersistedResume,
  downloadPersistedResume,
  loadPersistedResumeBase64,
  persistResumeDocument,
} from '../lib/resumeCloudStorage';
import type { CandidateProfile, ResumeVersionItem } from '../types/applyain';

interface CandidateProfileViewProps {
  uid: string | null;
  profile: CandidateProfile;
  isDemoMode: boolean;
  isSignedIn: boolean;
  onSaveProfile: (updated: CandidateProfile, auditMessage?: string) => Promise<void>;
}

function splitCommaOrLines(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const CandidateProfileView: React.FC<CandidateProfileViewProps> = ({
  uid,
  profile,
  isDemoMode,
  isSignedIn,
  onSaveProfile,
}) => {
  const [draft, setDraft] = useState<CandidateProfile>(profile);
  const [uploading, setUploading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [newVersionLabel, setNewVersionLabel] = useState('');
  const [newVersionFocus, setNewVersionFocus] = useState('');

  React.useEffect(() => {
    setDraft(profile);
  }, [profile]);

  const runExtractionWithPersistedFallback = async (
    currentProfile: CandidateProfile,
    file?: File,
    base64Override?: string,
  ) => {
    setAnalyzing(true);
    setErrorMessage('');

    try {
      let base64Data = base64Override;
      let mimeType = currentProfile.resumeMimeType;
      let fileName = currentProfile.resumeFileName;

      if (!file && !base64Data) {
        if (!uid || !currentProfile.resumeStorageKey) {
          throw new Error('No stored resume file is available to analyze. Please upload a PDF or DOCX resume.');
        }
        const loaded = await loadPersistedResumeBase64(
          uid,
          currentProfile.resumeStorageKey,
          currentProfile.resumeStorageProvider,
        );
        base64Data = loaded.base64Data;
        mimeType = mimeType || loaded.mimeType;
        fileName = fileName || loaded.fileName;
      }

      const result = await apiExtractResume<{
        extracted: Partial<CandidateProfile>;
      }>({
        file,
        fileName,
        mimeType,
        base64Data,
      });

      const populated: CandidateProfile = {
        ...currentProfile,
        fullName: result.extracted.fullName || currentProfile.fullName,
        headline: result.extracted.headline || currentProfile.headline,
        location: result.extracted.location || currentProfile.location,
        summary: result.extracted.summary || currentProfile.summary,
        employmentHistory:
          result.extracted.employmentHistory && result.extracted.employmentHistory.length > 0
            ? result.extracted.employmentHistory
            : currentProfile.employmentHistory,
        education:
          result.extracted.education && result.extracted.education.length > 0
            ? result.extracted.education
            : currentProfile.education,
        certifications:
          result.extracted.certifications && result.extracted.certifications.length > 0
            ? result.extracted.certifications
            : currentProfile.certifications,
        technicalSkills:
          result.extracted.technicalSkills && result.extracted.technicalSkills.length > 0
            ? result.extracted.technicalSkills
            : currentProfile.technicalSkills,
        transferableSkills:
          result.extracted.transferableSkills && result.extracted.transferableSkills.length > 0
            ? result.extracted.transferableSkills
            : currentProfile.transferableSkills,
        leadershipExperience:
          result.extracted.leadershipExperience && result.extracted.leadershipExperience.length > 0
            ? result.extracted.leadershipExperience
            : currentProfile.leadershipExperience,
        accomplishments:
          result.extracted.accomplishments && result.extracted.accomplishments.length > 0
            ? result.extracted.accomplishments
            : currentProfile.accomplishments,
        projects:
          result.extracted.projects && result.extracted.projects.length > 0
            ? result.extracted.projects
            : currentProfile.projects,
        extractionStatus: 'completed',
        extractionError: '',
        verificationStatus: 'unverified',
        verifiedAt: '',
      };

      setDraft(populated);
      await onSaveProfile(
        populated,
        `AI extracted profile details from "${currentProfile.resumeFileName}". Awaiting user verification.`,
      );
      setStatusMessage(
        'Resume analysis complete. Review every section below and click "Confirm & Verify Profile" to confirm accuracy.',
      );
    } catch (error) {
      const friendly =
        error instanceof Error
          ? error.message
          : 'AI extraction could not complete right now. Your uploaded resume and profile were preserved.';
      const failedState: CandidateProfile = {
        ...currentProfile,
        extractionStatus: 'failed',
        extractionError: friendly.slice(0, 500),
      };
      setDraft(failedState);
      await onSaveProfile(
        failedState,
        `Resume saved, but AI extraction paused: ${friendly.slice(0, 120)}`,
      ).catch(() => {});
      setErrorMessage(friendly);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleResumeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (isDemoMode || !isSignedIn || !uid) {
      setErrorMessage('Switch to Live Workspace and sign in with Google to upload a resume.');
      return;
    }

    setUploading(true);
    setErrorMessage('');
    setStatusMessage('');

    try {
      // Step 1-3: Validate file type/content/size and persist file BEFORE AI extraction
      const stored = await persistResumeDocument(uid, file, {
        storageKey: draft.resumeStorageKey,
        storageProvider: draft.resumeStorageProvider,
      });

      // Step 4: Save stored resume metadata to candidate profile immediately
      const savedMetaProfile: CandidateProfile = {
        ...draft,
        resumeFileName: stored.fileName,
        resumeMimeType: stored.mimeType,
        resumeStorageKey: stored.storageKey,
        resumeStorageProvider: stored.storageProvider,
        resumeSizeBytes: stored.sizeBytes,
        resumeUploadedAt: stored.uploadedAt,
        extractionStatus: 'extracting',
        extractionError: '',
        verificationStatus: 'unverified',
        verifiedAt: '',
      };

      setDraft(savedMetaProfile);
      await onSaveProfile(
        savedMetaProfile,
        `Saved resume file "${stored.fileName}" to private cloud storage.`,
      );
      setStatusMessage(
        `Saved "${stored.fileName}" securely. Running AI profile extraction as a separate step...`,
      );
      setUploading(false);

      // Step 5-7: Run AI extraction separately; preserves file & existing profile if AI fails
      await runExtractionWithPersistedFallback(savedMetaProfile, file, stored.base64Data);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Could not validate or store the selected resume.',
      );
      setUploading(false);
    }
  };

  const handleRetryAnalysis = async () => {
    if (isDemoMode || !isSignedIn || !uid || !draft.resumeStorageKey) return;
    setStatusMessage('Retrying AI analysis using your saved resume document...');
    await runExtractionWithPersistedFallback(draft);
  };

  const handleDownloadResume = async () => {
    if (isDemoMode || !isSignedIn || !uid || !draft.resumeStorageKey) return;
    setErrorMessage('');
    try {
      if (
        draft.resumeStorageProvider === 'firebase_storage' ||
        draft.resumeStorageProvider === 'firestore_blob'
      ) {
        await downloadPersistedResume(
          uid,
          draft.resumeStorageKey,
          draft.resumeFileName,
          draft.resumeMimeType,
          draft.resumeStorageProvider,
        );
      } else {
        await apiDownloadResume(draft.resumeStorageKey, draft.resumeFileName);
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Could not download stored resume file.',
      );
    }
  };

  const handleDeleteResumeFile = async () => {
    if (isDemoMode || !isSignedIn || !uid || !draft.resumeStorageKey) return;
    setSaving(true);
    setErrorMessage('');
    try {
      if (
        draft.resumeStorageProvider === 'firebase_storage' ||
        draft.resumeStorageProvider === 'firestore_blob'
      ) {
        await deletePersistedResume(uid, draft.resumeStorageKey, draft.resumeStorageProvider);
      } else {
        await apiDelete(`/api/resume/${encodeURIComponent(draft.resumeStorageKey)}`);
      }
      const updated: CandidateProfile = {
        ...draft,
        resumeFileName: '',
        resumeMimeType: '',
        resumeStorageKey: '',
        resumeStorageProvider: 'none',
        resumeSizeBytes: 0,
        resumeUploadedAt: '',
        extractionStatus: 'idle',
        extractionError: '',
      };
      setDraft(updated);
      await onSaveProfile(updated, 'Deleted stored resume file from private storage.');
      setStatusMessage('Stored resume file deleted. Your profile entries were kept intact.');
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Failed to delete stored resume.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyAndSave = async (verify: boolean) => {
    setSaving(true);
    setErrorMessage('');
    setStatusMessage('');
    try {
      const updated: CandidateProfile = {
        ...draft,
        verificationStatus: verify ? 'verified' : draft.verificationStatus,
        verifiedAt: verify ? new Date().toISOString() : draft.verifiedAt,
      };
      setDraft(updated);
      await onSaveProfile(
        updated,
        verify
          ? 'Candidate confirmed and verified resume profile.'
          : 'Saved candidate profile edits.',
      );
      setStatusMessage(
        verify
          ? 'Profile confirmed and marked Verified for AI qualification matching.'
          : 'Profile edits saved.',
      );
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddResumeVersion = () => {
    if (!newVersionLabel.trim()) return;
    const item: ResumeVersionItem = {
      id: `rv_${crypto.randomUUID().slice(0, 8)}`,
      label: newVersionLabel.trim(),
      targetFocus: newVersionFocus.trim() || 'General',
      updatedAt: new Date().toISOString(),
    };
    setDraft((prev) => ({
      ...prev,
      resumeVersions: [...prev.resumeVersions, item].slice(0, 15),
    }));
    setNewVersionLabel('');
    setNewVersionFocus('');
  };

  const storageBackendLabel =
    draft.resumeStorageProvider === 'firebase_storage'
      ? 'Firebase Cloud Storage'
      : draft.resumeStorageProvider === 'firestore_blob'
        ? 'Cloud Firestore Encrypted Document Vault'
        : 'Legacy Server Storage';

  return (
    <div className="space-y-6">
      {/* Header & Verification Status */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Candidate Profile
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Resumes are stored privately before AI extraction runs. Review every extracted credential and edit manually before verifying.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span
            className={`text-xs font-semibold ${
              draft.verificationStatus === 'verified' ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            {draft.verificationStatus === 'verified'
              ? `Verified${draft.verifiedAt ? ` · ${draft.verifiedAt.slice(0, 10)}` : ''}`
              : 'Needs Verification'}
          </span>
          {!isDemoMode && isSignedIn && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleVerifyAndSave(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              Save Draft
            </button>
          )}
          <button
            type="button"
            disabled={saving || isDemoMode || !isSignedIn}
            onClick={() => void handleVerifyAndSave(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Confirm & Verify Profile'}</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
          {statusMessage}
        </div>
      )}
      {errorMessage && (
        <div className="text-sm text-red-900 bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-medium">{errorMessage}</div>
              {draft.resumeStorageKey && (
                <div className="text-xs text-red-700 mt-0.5">
                  Your uploaded resume &ldquo;{draft.resumeFileName}&rdquo; and existing profile fields are safely saved. No re-upload needed.
                </div>
              )}
            </div>
          </div>
          {!isDemoMode && isSignedIn && draft.resumeStorageKey && (
            <button
              type="button"
              disabled={analyzing}
              onClick={() => void handleRetryAnalysis()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${analyzing ? 'animate-spin' : ''}`} />
              <span>{analyzing ? 'Retrying...' : 'Retry AI Analysis'}</span>
            </button>
          )}
        </div>
      )}

      {/* Resume Upload & Decoupled Cloud Storage Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Resume Document (PDF / DOCX · Max 8 MB)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Validates magic-byte file integrity, saves privately to your account first, and extracts credentials in a separate step.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0">
            <Upload className="w-4 h-4" />
            <span>
              {uploading
                ? 'Saving Document...'
                : analyzing
                  ? 'Analyzing Resume...'
                  : 'Upload PDF or DOCX'}
            </span>
            <input
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(e) => void handleResumeUpload(e)}
              disabled={uploading || analyzing || isDemoMode || !isSignedIn}
              className="hidden"
            />
          </label>
        </div>

        {draft.resumeFileName ? (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 text-xs">
            <div className="flex items-center gap-2 text-slate-700">
              <FileText className="w-4 h-4 text-slate-400 shrink-0" />
              <div>
                <span className="font-semibold text-slate-900">{draft.resumeFileName}</span>
                {draft.resumeSizeBytes ? (
                  <>
                    <span className="mx-1.5 text-slate-300">·</span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {formatFileSize(draft.resumeSizeBytes)}
                    </span>
                  </>
                ) : null}
                {draft.resumeUploadedAt && (
                  <>
                    <span className="mx-1.5 text-slate-300">·</span>
                    <span className="font-mono tabular-nums text-slate-500">
                      Saved {draft.resumeUploadedAt.slice(0, 10)} ({storageBackendLabel})
                    </span>
                  </>
                )}
                {draft.extractionStatus === 'failed' && (
                  <div className="text-amber-700 font-medium mt-0.5">
                    AI extraction paused — document preserved. Retry AI analysis or edit fields manually below.
                  </div>
                )}
              </div>
            </div>

            {!isDemoMode && isSignedIn && draft.resumeStorageKey && (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={() => void handleRetryAnalysis()}
                  className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-medium disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${analyzing ? 'animate-spin' : ''}`} />
                  <span>{analyzing ? 'Analyzing...' : 'Retry AI Analysis'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadResume()}
                  className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 font-medium"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleDeleteResumeFile()}
                  className="inline-flex items-center gap-1 text-red-600 hover:text-red-700 font-medium"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete file</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="text-xs text-slate-500 pt-2 border-t border-slate-200">
            No resume uploaded yet. Upload a PDF or DOCX to extract your experience without fabricating credentials, or fill in your profile manually below.
          </div>
        )}
      </section>

      {/* Core Identity & Summary */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="font-display text-base font-semibold text-slate-900">Core Summary</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="block text-xs font-medium text-slate-700">
            Full Name
            <input
              type="text"
              value={draft.fullName}
              disabled={isDemoMode}
              onChange={(e) => setDraft({ ...draft, fullName: e.target.value })}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Headline
            <input
              type="text"
              value={draft.headline}
              disabled={isDemoMode}
              onChange={(e) => setDraft({ ...draft, headline: e.target.value })}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Location
            <input
              type="text"
              value={draft.location}
              disabled={isDemoMode}
              onChange={(e) => setDraft({ ...draft, location: e.target.value })}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
            />
          </label>
        </div>

        <label className="block text-xs font-medium text-slate-700">
          Professional Summary
          <textarea
            rows={3}
            value={draft.summary}
            disabled={isDemoMode}
            onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
            className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
          />
        </label>
      </section>

      {/* Skills, Leadership, Certifications, Accomplishments */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <h3 className="font-display text-base font-semibold text-slate-900">
          Verified Skills, Credentials &amp; Leadership
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <label className="block text-xs font-medium text-slate-700">
            Technical Skills (comma or line separated)
            <textarea
              rows={3}
              disabled={isDemoMode}
              value={draft.technicalSkills.join(', ')}
              onChange={(e) =>
                setDraft({ ...draft, technicalSkills: splitCommaOrLines(e.target.value) })
              }
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Transferable Skills (comma or line separated)
            <textarea
              rows={3}
              disabled={isDemoMode}
              value={draft.transferableSkills.join(', ')}
              onChange={(e) =>
                setDraft({ ...draft, transferableSkills: splitCommaOrLines(e.target.value) })
              }
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Certifications (one per line)
            <textarea
              rows={3}
              disabled={isDemoMode}
              value={draft.certifications.join('\n')}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  certifications: e.target.value
                    .split('\n')
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Leadership Experience (one per line)
            <textarea
              rows={3}
              disabled={isDemoMode}
              value={draft.leadershipExperience.join('\n')}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  leadershipExperience: e.target.value
                    .split('\n')
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </label>
        </div>

        <label className="block text-xs font-medium text-slate-700">
          Key Accomplishments (one per line)
          <textarea
            rows={3}
            disabled={isDemoMode}
            value={draft.accomplishments.join('\n')}
            onChange={(e) =>
              setDraft({
                ...draft,
                accomplishments: e.target.value
                  .split('\n')
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
            className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
        </label>
      </section>

      {/* Employment History & Education */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Employment History ({draft.employmentHistory.length})
            </h3>
            {!isDemoMode && (
              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    employmentHistory: [
                      ...prev.employmentHistory,
                      {
                        id: `emp_${crypto.randomUUID().slice(0, 8)}`,
                        company: 'Employer Name',
                        title: 'Role Title',
                        startDate: '',
                        endDate: '',
                        current: false,
                        location: '',
                        highlights: [],
                      },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add role</span>
              </button>
            )}
          </div>

          {draft.employmentHistory.length === 0 ? (
            <p className="text-xs text-slate-500">
              No employment records yet. Upload a resume or add a position manually.
            </p>
          ) : (
            <div className="divide-y divide-slate-200">
              {draft.employmentHistory.map((emp, idx) => (
                <div key={emp.id} className="py-4 first:pt-1 last:pb-1 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={emp.title}
                      disabled={isDemoMode}
                      onChange={(e) => {
                        const next = [...draft.employmentHistory];
                        next[idx] = { ...emp, title: e.target.value };
                        setDraft({ ...draft, employmentHistory: next });
                      }}
                      placeholder="Job Title"
                      className="px-2.5 py-1.5 text-sm font-medium border border-slate-200 rounded-lg"
                    />
                    <input
                      type="text"
                      value={emp.company}
                      disabled={isDemoMode}
                      onChange={(e) => {
                        const next = [...draft.employmentHistory];
                        next[idx] = { ...emp, company: e.target.value };
                        setDraft({ ...draft, employmentHistory: next });
                      }}
                      placeholder="Employer"
                      className="px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>
                      {emp.startDate || 'Start'} — {emp.current ? 'Present' : emp.endDate || 'End'}
                      {emp.location ? ` · ${emp.location}` : ''}
                    </span>
                    {!isDemoMode && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            employmentHistory: draft.employmentHistory.filter(
                              (item) => item.id !== emp.id,
                            ),
                          })
                        }
                        className="text-red-600 hover:text-red-700"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  {emp.highlights.length > 0 && (
                    <ul className="list-disc pl-4 text-xs text-slate-600 space-y-1">
                      {emp.highlights.map((h, i) => (
                        <li key={i}>{h}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Education &amp; Projects
            </h3>
            {!isDemoMode && (
              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    education: [
                      ...prev.education,
                      {
                        id: `edu_${crypto.randomUUID().slice(0, 8)}`,
                        institution: 'Institution Name',
                        degree: 'Degree',
                        fieldOfStudy: 'Field',
                        graduationDate: '',
                      },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add education</span>
              </button>
            )}
          </div>

          <div className="divide-y divide-slate-200">
            {draft.education.map((edu, idx) => (
              <div key={edu.id} className="py-3 first:pt-1 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={edu.degree}
                    disabled={isDemoMode}
                    onChange={(e) => {
                      const next = [...draft.education];
                      next[idx] = { ...edu, degree: e.target.value };
                      setDraft({ ...draft, education: next });
                    }}
                    placeholder="Degree"
                    className="px-2.5 py-1.5 text-sm font-medium border border-slate-200 rounded-lg"
                  />
                  <input
                    type="text"
                    value={edu.fieldOfStudy}
                    disabled={isDemoMode}
                    onChange={(e) => {
                      const next = [...draft.education];
                      next[idx] = { ...edu, fieldOfStudy: e.target.value };
                      setDraft({ ...draft, education: next });
                    }}
                    placeholder="Field of Study"
                    className="px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>
                    {edu.institution} {edu.graduationDate ? `· ${edu.graduationDate}` : ''}
                  </span>
                  {!isDemoMode && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          education: draft.education.filter((x) => x.id !== edu.id),
                        })
                      }
                      className="text-red-600 hover:text-red-700"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {draft.projects.length > 0 && (
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <h4 className="text-xs font-semibold text-slate-700">Professional Projects</h4>
              {draft.projects.map((proj) => (
                <div key={proj.id} className="text-xs space-y-1">
                  <div className="font-semibold text-slate-900">
                    {proj.name} <span className="text-slate-400 font-normal">· {proj.role}</span>
                  </div>
                  <p className="text-slate-600">{proj.summary}</p>
                  {proj.technologies.length > 0 && (
                    <div className="text-slate-500">{proj.technologies.join(' · ')}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Resume Versions Catalog */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900">
            Resume Versions Tracked in Analytics
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Track which tailored resume version you submit per application for conversion analytics.
          </p>
        </div>

        <div className="divide-y divide-slate-200">
          {draft.resumeVersions.map((ver) => (
            <div key={ver.id} className="py-2.5 flex items-center justify-between gap-4 text-sm">
              <div>
                <span className="font-medium text-slate-900">{ver.label}</span>
                <span className="mx-2 text-slate-300">·</span>
                <span className="text-xs text-slate-500">{ver.targetFocus}</span>
              </div>
              {!isDemoMode && draft.resumeVersions.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      resumeVersions: draft.resumeVersions.filter((v) => v.id !== ver.id),
                    })
                  }
                  className="text-xs text-red-600 hover:text-red-700"
                >
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>

        {!isDemoMode && (
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <input
              type="text"
              placeholder="Version label (e.g. Systems Lead v3)"
              value={newVersionLabel}
              onChange={(e) => setNewVersionLabel(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg flex-1 min-w-[200px]"
            />
            <input
              type="text"
              placeholder="Target focus"
              value={newVersionFocus}
              onChange={(e) => setNewVersionFocus(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg flex-1 min-w-[180px]"
            />
            <button
              type="button"
              onClick={handleAddResumeVersion}
              className="px-3 py-1.5 text-xs font-medium text-slate-900 bg-slate-100 rounded-lg hover:bg-slate-200"
            >
              Add version
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
