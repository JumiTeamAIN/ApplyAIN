import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cpu,
  Play,
  RefreshCw,
  Save,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { apiGetJson, apiPostJson, apiPutJson } from '../lib/apiClient';
import type {
  AIModelConfig,
  AIModelDefinition,
  AITelemetrySummary,
} from '../types/applyain';

interface AdminOverviewResponse {
  appName: string;
  version: string;
  startedAt: string;
  firebase?: {
    projectId: string;
    firestoreDatabaseId: string;
    configHasExplicitDatabaseId: boolean;
  };
  modelConfig: AIModelConfig;
  models: AIModelDefinition[];
  telemetry: AITelemetrySummary;
  services: {
    aiConfigured: boolean;
    discoveryActive: boolean;
    connectors: string[];
    schedulerEndpointReady: boolean;
    externalSchedulerSecretConfigured: boolean;
    gmailIntegration: {
      providerId: string;
      displayName: string;
      requiredReadonlyScope: string;
      connected: boolean;
      note?: string;
    };
    storageBackend: string;
  };
}

interface ModelTestResult {
  modelId: string;
  available: boolean;
  latencyMs: number;
  message: string;
}

export const PlatformOwnerView: React.FC = () => {
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  // Editable model config state
  const [autoSelect, setAutoSelect] = useState(true);
  const [primaryRoutineModel, setPrimaryRoutineModel] = useState('');
  const [primaryReasoningModel, setPrimaryReasoningModel] = useState('');
  const [fallbackChain, setFallbackChain] = useState<string[]>([]);
  const [savingConfig, setSavingConfig] = useState(false);

  // Model availability test state
  const [testingModels, setTestingModels] = useState(false);
  const [testResults, setTestResults] = useState<Record<string, ModelTestResult>>({});

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await apiGetJson<AdminOverviewResponse>('/api/admin/overview');
      setOverview(data);
      setAutoSelect(data.modelConfig.autoSelect);
      setPrimaryRoutineModel(data.modelConfig.primaryRoutineModel);
      setPrimaryReasoningModel(data.modelConfig.primaryReasoningModel);
      setFallbackChain(data.modelConfig.fallbackChain);
    } catch (error) {
      setErrorMsg(
        error instanceof Error
          ? error.message
          : 'Unable to load Platform Owner Center. Admin authorization required.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const res = await apiPutJson<{
        modelConfig: AIModelConfig;
        models: AIModelDefinition[];
      }>('/api/admin/model-config', {
        autoSelect,
        primaryRoutineModel,
        primaryReasoningModel,
        fallbackChain,
      });
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              modelConfig: res.modelConfig,
              models: res.models,
            }
          : prev,
      );
      setNoticeMsg(
        `Saved AI model policy (updated by ${res.modelConfig.updatedBy}).`,
      );
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Failed to update model config.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleRunAvailabilityTests = async () => {
    setTestingModels(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const res = await apiPostJson<{
        models: AIModelDefinition[];
        results: ModelTestResult[];
      }>('/api/admin/test-models', {});
      const map: Record<string, ModelTestResult> = {};
      for (const r of res.results) {
        map[r.modelId] = r;
      }
      setTestResults(map);
      setOverview((prev) => (prev ? { ...prev, models: res.models } : prev));
      const passing = res.results.filter((r) => r.available).length;
      setNoticeMsg(
        `Model availability test completed: ${passing} of ${res.results.length} models responded successfully.`,
      );
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Model availability test failed.',
      );
    } finally {
      setTestingModels(false);
    }
  };

  const toggleFallbackModel = (modelId: string) => {
    setFallbackChain((prev) =>
      prev.includes(modelId) ? prev.filter((id) => id !== modelId) : [...prev, modelId],
    );
  };

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4">
        <div className="h-5 w-56 bg-slate-200 rounded animate-pulse" />
        <div className="h-24 w-full bg-slate-100 rounded animate-pulse" />
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-3">
        <h2 className="font-display text-lg font-semibold text-slate-900">
          Platform Owner Center
        </h2>
        <p className="text-sm text-red-700">
          {errorMsg || 'Access denied. Platform Owner privileges are verified server-side.'}
        </p>
      </div>
    );
  }

  const { telemetry, services, models } = overview;
  const successRate =
    telemetry.totalRequests > 0
      ? Math.round((telemetry.successCount / telemetry.totalRequests) * 100)
      : 100;
  const fallbackRate =
    telemetry.totalRequests > 0
      ? Math.round((telemetry.fallbackCount / telemetry.totalRequests) * 100)
      : 0;
  const totalTokens = telemetry.totalPromptTokens + telemetry.totalOutputTokens;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-600" />
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Platform Owner Center
            </h2>
          </div>
          <p className="text-sm text-slate-600 mt-1">
            Backend-authorized AI model routing, telemetry, cost tracking, and infrastructure diagnostics for{' '}
            <span className="font-medium text-slate-800">{overview.appName}</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadOverview()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Telemetry</span>
        </button>
      </div>

      {errorMsg && (
        <div className="text-xs text-red-900 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          {errorMsg}
        </div>
      )}
      {noticeMsg && (
        <div className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
          {noticeMsg}
        </div>
      )}

      {/* AI Service Health & Cost KPI Strip */}
      <section className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs text-slate-500">AI Service Health</div>
          <div
            className={`mt-1 font-display text-lg font-bold ${
              services.aiConfigured ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {services.aiConfigured ? 'Operational' : 'Key Missing'}
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            Avg latency: {telemetry.avgLatencyMs} ms
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Request Success Rate</div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900">
            {successRate}%
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {telemetry.successCount} ok / {telemetry.failureCount} failed
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Fallback Frequency</div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900">
            {fallbackRate}%
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {telemetry.fallbackCount} fallback events
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Token Consumption</div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900">
            {totalTokens.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            In: {telemetry.totalPromptTokens.toLocaleString()} · Out:{' '}
            {telemetry.totalOutputTokens.toLocaleString()}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Est. AI Operating Cost</div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900">
            ${telemetry.estimatedCostUsd.toFixed(4)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Session aggregate (USD)
          </div>
        </div>
      </section>

      {/* AI Model Configuration & Runtime Routing */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Cpu className="w-5 h-5 text-blue-600" />
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                AI Model Routing &amp; Fallback Policy
              </h3>
              <p className="text-xs text-slate-500">
                Adjust active primary and fallback Gemini models at runtime without modifying source code.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={testingModels}
            onClick={() => void handleRunAvailabilityTests()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Play className={`w-3.5 h-3.5 ${testingModels ? 'animate-pulse' : ''}`} />
            <span>{testingModels ? 'Testing Models...' : 'Test Model Availability'}</span>
          </button>
        </div>

        <form onSubmit={(e) => void handleSaveConfig(e)} className="space-y-4 pt-2 border-t border-slate-200">
          <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800">
            <input
              type="checkbox"
              checked={autoSelect}
              onChange={(e) => setAutoSelect(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>
              Enable Automatic Model Selection (routes routine tasks like email classification to Flash-Lite and complex grounding/resume tasks to Flash)
            </span>
          </label>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block text-xs font-medium text-slate-700">
              Primary Routine Task Model (Email / Parsing / Insights)
              <select
                value={primaryRoutineModel}
                onChange={(e) => setPrimaryRoutineModel(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName} ({m.id}) — {m.tier}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Primary Complex / Grounding Model (Resume PDF / Search Discovery / Qualification)
              <select
                value={primaryReasoningModel}
                onChange={(e) => setPrimaryReasoningModel(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName} ({m.id}) — {m.tier}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-700">
              Fallback Chain Members (tried automatically on HTTP 429 / 500 / 502 / 503 / 504)
            </div>
            <div className="flex flex-wrap gap-4">
              {models.map((m) => (
                <label key={m.id} className="inline-flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={fallbackChain.includes(m.id)}
                    onChange={() => toggleFallbackModel(m.id)}
                    className="rounded border-slate-300"
                  />
                  <span>
                    {m.displayName} <span className="font-mono text-slate-400">({m.id})</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="text-xs text-slate-500">
              Last updated: <span className="font-mono">{overview.modelConfig.updatedAt.slice(0, 19).replace('T', ' ')}</span> by{' '}
              <span className="font-medium text-slate-700">{overview.modelConfig.updatedBy}</span>
            </span>

            <button
              type="submit"
              disabled={savingConfig}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingConfig ? 'Saving Policy...' : 'Save Model Settings'}</span>
            </button>
          </div>
        </form>

        {/* Supported Models Catalog & Availability Results */}
        <div className="overflow-x-auto pt-2 border-t border-slate-200">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 pr-4">Model ID</th>
                <th className="py-2.5 px-3">Tier</th>
                <th className="py-2.5 px-3">Capabilities (PDF / JSON / Search)</th>
                <th className="py-2.5 px-3 text-right">Pricing / 1M Tokens</th>
                <th className="py-2.5 pl-3 text-right">Live Probe</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {models.map((m) => {
                const probe = testResults[m.id];
                return (
                  <tr key={m.id}>
                    <td className="py-2.5 pr-4">
                      <div className="font-medium text-slate-900">{m.displayName}</div>
                      <div className="font-mono text-slate-500">{m.id}</div>
                    </td>
                    <td className="py-2.5 px-3 capitalize text-slate-700">{m.tier}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-700">
                      {m.supportsPdf ? 'PDF' : '—'} · {m.supportsStructuredJson ? 'JSON' : '—'} ·{' '}
                      {m.supportsGoogleSearch ? 'Search' : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      ${m.inputCostPer1MTokensUsd.toFixed(2)} / ${m.outputCostPer1MTokensUsd.toFixed(2)}
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      {probe ? (
                        probe.available ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium font-mono tabular-nums">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            OK ({probe.latencyMs}ms)
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 text-red-700 font-medium"
                            title={probe.message}
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Unavailable
                          </span>
                        )
                      ) : m.validated ? (
                        <span className="text-emerald-700 font-medium">Catalog verified</span>
                      ) : (
                        <span className="text-slate-400">Not probed</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Subsystem & Platform Services Status */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Activity className="w-5 h-5 text-blue-600" />
          <h3 className="font-display text-base font-semibold text-slate-900">
            Platform Subsystems &amp; Build Status
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div className="border border-slate-200 rounded-lg p-4 space-y-1">
            <div className="font-semibold text-slate-900">Job Discovery Service</div>
            <div className="text-emerald-700 font-medium">
              {services.discoveryActive ? 'Operational (Gemini Search Grounding + ATS Connectors)' : 'Offline'}
            </div>
            <div className="text-slate-500">
              Connectors: {services.connectors.join(', ')}
            </div>
          </div>

          <div className="border border-slate-200 rounded-lg p-4 space-y-1">
            <div className="font-semibold text-slate-900">Scheduled Discovery Tasks</div>
            <div className="text-slate-700 font-medium">
              Endpoint ready · External Cloud Scheduler:{' '}
              {services.externalSchedulerSecretConfigured ? 'Configured' : 'Manual Trigger Only'}
            </div>
            <div className="text-slate-500">
              Users configure per-profile schedules in Job Discovery; unattended cron requires Google Cloud Scheduler.
            </div>
          </div>

          <div className="border border-slate-200 rounded-lg p-4 space-y-1">
            <div className="font-semibold text-slate-900">Gmail OAuth Integration</div>
            <div className="text-emerald-700 font-medium">
              {services.gmailIntegration.displayName}
            </div>
            <div className="text-slate-500 font-mono truncate">
              {services.gmailIntegration.requiredReadonlyScope}
            </div>
          </div>

          <div className="border border-slate-200 rounded-lg p-4 space-y-1">
            <div className="font-semibold text-slate-900">Firestore &amp; Resume Storage</div>
            <div className="text-emerald-700 font-medium">
              {overview.firebase
                ? `${overview.firebase.projectId} (${overview.firebase.firestoreDatabaseId})`
                : 'Named Database Active'}
            </div>
            <div className="text-slate-500">{services.storageBackend}</div>
          </div>

          <div className="border border-slate-200 rounded-lg p-4 space-y-1 md:col-span-2">
            <div className="font-semibold text-slate-900">Application Version &amp; Build</div>
            <div className="font-mono text-slate-800">
              {overview.appName} v{overview.version}
            </div>
            <div className="text-slate-500 font-mono">
              Server started: {overview.startedAt}
            </div>
          </div>
        </div>
      </section>

      {/* Non-PII Recent Telemetry Events */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Recent AI Execution Telemetry (Non-PII)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Logs model routing, latency, fallbacks, status codes, and token cost without storing candidate resume text or API keys.
          </p>
        </div>

        {telemetry.recentEvents.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">
            No AI calls recorded in this server session yet. Run resume extraction, job discovery, qualification, or email analysis to populate metrics.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 bg-slate-50/60">
                  <th className="py-2.5 px-6">Task</th>
                  <th className="py-2.5 px-3">Model Used</th>
                  <th className="py-2.5 px-3">Outcome</th>
                  <th className="py-2.5 px-3 text-right">Latency</th>
                  <th className="py-2.5 px-3 text-right">Tokens</th>
                  <th className="py-2.5 px-3 text-right">Est. Cost</th>
                  <th className="py-2.5 px-6 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {telemetry.recentEvents.slice(0, 20).map((evt) => (
                  <tr key={evt.id}>
                    <td className="py-2.5 px-6 font-medium text-slate-900">{evt.taskType}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-700">
                      {evt.modelUsed}
                      {evt.fallbackUsed && (
                        <span className="ml-1.5 text-amber-700">(fallback from {evt.modelRequested})</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      {evt.success ? (
                        <span className="text-emerald-700 font-medium">Success</span>
                      ) : (
                        <span className="text-red-700 font-medium">
                          Error {evt.statusCode || ''}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {evt.latencyMs} ms
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {evt.totalTokens.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      ${evt.estimatedCostUsd.toFixed(5)}
                    </td>
                    <td className="py-2.5 px-6 text-right font-mono text-slate-500">
                      {evt.timestamp.slice(11, 19)} UTC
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
