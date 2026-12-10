import React, { useState } from 'react';
import { ExternalLink, Globe, Plus, RefreshCw, Search } from 'lucide-react';
import { apiPostJson } from '../lib/apiClient';
import type {
  EducationCategory,
  JobRecord,
  WorkArrangement,
} from '../types/applyain';

interface DiscoveredJobPayload {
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
  isExpired: boolean;
}

interface JobDiscoveryViewProps {
  existingJobs: JobRecord[];
  isDemoMode: boolean;
  isSignedIn: boolean;
  onSaveDiscoveredJob: (
    payload: DiscoveredJobPayload,
    isDuplicate: boolean,
    duplicateOfJobId: string | null,
    runQualification: boolean,
  ) => Promise<void>;
  onVerifyExistingJob: (job: JobRecord) => Promise<void>;
}

export const JobDiscoveryView: React.FC<JobDiscoveryViewProps> = ({
  existingJobs,
  isDemoMode,
  isSignedIn,
  onSaveDiscoveredJob,
  onVerifyExistingJob,
}) => {
  const [mode, setMode] = useState<'url' | 'paste' | 'connector'>('url');
  const [jobUrl, setJobUrl] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [pasteUrl, setPasteUrl] = useState('');
  const [pasteEmployer, setPasteEmployer] = useState('');
  const [pasteTitle, setPasteTitle] = useState('');

  const [connectorId, setConnectorId] = useState<'greenhouse' | 'lever'>('greenhouse');
  const [boardSlug, setBoardSlug] = useState('');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  const [previewItems, setPreviewItems] = useState<
    Array<{
      job: DiscoveredJobPayload;
      isDuplicate: boolean;
      duplicateOfJobId: string | null;
    }>
  >([]);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  const requireLiveAuth = () => {
    if (isDemoMode || !isSignedIn) {
      setErrorMsg(
        'Switch to Live Workspace and sign in with Google to import URLs or query live employer feeds.',
      );
      return false;
    }
    return true;
  };

  const handleImportUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireLiveAuth()) return;
    setLoading(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const res = await apiPostJson<{
        job: DiscoveredJobPayload;
        isDuplicate: boolean;
        duplicateOfJobId: string | null;
      }>('/api/discovery/import-url', {
        url: jobUrl,
        existingJobs,
      });
      setPreviewItems([res]);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Failed to import job URL.');
    } finally {
      setLoading(false);
    }
  };

  const handleParseText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireLiveAuth()) return;
    setLoading(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const res = await apiPostJson<{
        job: DiscoveredJobPayload;
        isDuplicate: boolean;
        duplicateOfJobId: string | null;
      }>('/api/discovery/parse-text', {
        rawText: pasteText,
        applicationUrl: pasteUrl,
        employerHint: pasteEmployer,
        titleHint: pasteTitle,
        existingJobs,
      });
      setPreviewItems([res]);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Failed to parse posting text.');
    } finally {
      setLoading(false);
    }
  };

  const handleQueryConnector = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireLiveAuth()) return;
    setLoading(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const res = await apiPostJson<{
        connector: string;
        results: Array<{
          job: DiscoveredJobPayload;
          isDuplicate: boolean;
          duplicateOfJobId: string | null;
        }>;
      }>('/api/discovery/connector', {
        connectorId,
        boardSlug,
        existingJobs,
      });
      setPreviewItems(res.results || []);
      if ((res.results || []).length === 0) {
        setNoticeMsg('No active postings returned for that board slug.');
      }
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Board query failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleAddPreviewItem = async (
    item: {
      job: DiscoveredJobPayload;
      isDuplicate: boolean;
      duplicateOfJobId: string | null;
    },
    runQualification: boolean,
  ) => {
    setLoading(true);
    setErrorMsg('');
    try {
      await onSaveDiscoveredJob(
        item.job,
        item.isDuplicate,
        item.duplicateOfJobId,
        runQualification,
      );
      setPreviewItems((prev) => prev.filter((p) => p !== item));
      setNoticeMsg(
        runQualification
          ? `Added "${item.job.title}" and evaluated qualification match.`
          : `Added "${item.job.title}" to your tracker.`,
      );
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not save job record.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Intelligent Job Discovery
        </h2>
        <p className="text-sm text-slate-600 mt-1">
          Import roles by URL, parse copied posting text, or query authorized public job board APIs. No job listings or compensation figures are ever fabricated.
        </p>
      </div>

      {/* Discovery Method Selector */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setMode('url')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              mode === 'url'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Manual Entry by URL
          </button>
          <button
            type="button"
            onClick={() => setMode('paste')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              mode === 'paste'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Paste Job Text
          </button>
          <button
            type="button"
            onClick={() => setMode('connector')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              mode === 'connector'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Public Job Board API
          </button>
        </div>

        {mode === 'url' && (
          <form onSubmit={(e) => void handleImportUrl(e)} className="space-y-3">
            <label className="block text-xs font-medium text-slate-700">
              Employer Posting URL
              <div className="mt-1.5 flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  required
                  placeholder="https://company.com/careers/role-123"
                  value={jobUrl}
                  onChange={(e) => setJobUrl(e.target.value)}
                  className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Globe className="w-4 h-4" />
                  <span>{loading ? 'Fetching & parsing...' : 'Import & Parse URL'}</span>
                </button>
              </div>
            </label>
          </form>
        )}

        {mode === 'paste' && (
          <form onSubmit={(e) => void handleParseText(e)} className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                placeholder="Employer name (optional)"
                value={pasteEmployer}
                onChange={(e) => setPasteEmployer(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                placeholder="Job title (optional)"
                value={pasteTitle}
                onChange={(e) => setPasteTitle(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <input
                type="url"
                placeholder="Original application URL"
                value={pasteUrl}
                onChange={(e) => setPasteUrl(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <textarea
              rows={5}
              required
              placeholder="Paste the full job posting description here. Gemini extracts only factual requirements and disclosed compensation."
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>{loading ? 'Parsing...' : 'Extract Structured Job Record'}</span>
            </button>
          </form>
        )}

        {mode === 'connector' && (
          <form onSubmit={(e) => void handleQueryConnector(e)} className="space-y-3">
            <p className="text-xs text-slate-500">
              Connect to public read-only Greenhouse or Lever employer career boards using the company board slug (for example: <code className="font-mono">anthropic</code>, <code className="font-mono">figma</code>, or <code className="font-mono">stripe</code>).
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <select
                value={connectorId}
                onChange={(e) => setConnectorId(e.target.value as 'greenhouse' | 'lever')}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="greenhouse">Greenhouse Public API</option>
                <option value="lever">Lever Public API</option>
              </select>
              <input
                type="text"
                required
                placeholder="Employer board slug (e.g. figma)"
                value={boardSlug}
                onChange={(e) => setBoardSlug(e.target.value)}
                className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Search className="w-4 h-4" />
                <span>{loading ? 'Querying board...' : 'Fetch Live Postings'}</span>
              </button>
            </div>
          </form>
        )}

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
      </div>

      {/* Preview Extracted / Discovered Results */}
      {previewItems.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          <div className="px-6 py-4">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Discovered Postings Ready for Review ({previewItems.length})
            </h3>
          </div>
          {previewItems.map((item, idx) => (
            <div key={`${item.job.employer}-${item.job.title}-${idx}`} className="p-6 space-y-3">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-display text-base font-semibold text-slate-900">
                      {item.job.title}
                    </h4>
                    {item.isDuplicate && (
                      <span className="text-xs font-semibold text-amber-700">
                        · Possible Duplicate
                      </span>
                    )}
                    {item.job.isExpired && (
                      <span className="text-xs font-semibold text-red-700">· Expired Notice</span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500">
                    {item.job.employer} · {item.job.location} · {item.job.workArrangement} ·{' '}
                    {item.job.salaryDisclosed
                      ? `${item.job.salaryCurrency || 'USD'} ${(item.job.salaryMin || 0).toLocaleString()}–${(item.job.salaryMax || 0).toLocaleString()}`
                      : 'Compensation not disclosed'}
                  </div>
                  <div className="text-xs text-slate-500">
                    Source: {item.job.originalSource} · Education ({item.job.educationCategory}):{' '}
                    {item.job.educationRequirements}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleAddPreviewItem(item, false)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 whitespace-nowrap shrink-0"
                  >
                    Save only
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleAddPreviewItem(item, true)}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 whitespace-nowrap shrink-0"
                  >
                    Save &amp; Run AI Match
                  </button>
                </div>
              </div>
              <p className="text-xs text-slate-600 line-clamp-3">{item.job.description}</p>
            </div>
          ))}
        </section>
      )}

      {/* Existing Discovered Catalog & Verification Status */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Discovered Job Index ({existingJobs.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Includes discovery timestamps, duplicate flags, and live posting verification.
            </p>
          </div>
        </div>

        {existingJobs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No discovered jobs stored yet. Import a posting URL or fetch from a public board above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/60">
                  <th className="py-3 px-6">Role &amp; Employer</th>
                  <th className="py-3 px-4">Source</th>
                  <th className="py-3 px-4">Discovered / Verified</th>
                  <th className="py-3 px-4">Health</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {existingJobs.map((job) => (
                  <tr key={job.id} className="hover:bg-slate-50">
                    <td className="py-3 px-6">
                      <div className="text-sm font-medium text-slate-900">{job.title}</div>
                      <div className="text-slate-500">
                        {job.employer} · {job.location} · {job.workArrangement}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-600">{job.originalSource}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                      <div>Disc: {job.dateDiscovered.slice(0, 10)}</div>
                      <div>Ver: {job.dateLastVerified.slice(0, 10)}</div>
                    </td>
                    <td className="py-3 px-4">
                      {job.isExpired ? (
                        <span className="font-semibold text-red-700">Expired / Closed</span>
                      ) : job.isDuplicate ? (
                        <span className="font-semibold text-amber-700">Duplicate</span>
                      ) : (
                        <span className="text-emerald-700 font-medium">Active</span>
                      )}
                    </td>
                    <td className="py-3 px-6 text-right space-x-3 whitespace-nowrap">
                      {job.applicationUrl && (
                        <a
                          href={job.applicationUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 font-medium"
                        >
                          <span>Link</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {!isDemoMode && isSignedIn && job.applicationUrl && (
                        <button
                          type="button"
                          disabled={verifyingId === job.id}
                          onClick={async () => {
                            setVerifyingId(job.id);
                            try {
                              await onVerifyExistingJob(job);
                            } finally {
                              setVerifyingId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-medium"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${verifyingId === job.id ? 'animate-spin' : ''}`}
                          />
                          <span>Verify link</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
