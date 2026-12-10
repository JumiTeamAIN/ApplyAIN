import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import type {
  AIModelConfig,
  AIModelDefinition,
  AITelemetrySummary,
} from '../../src/types/applyain.ts';

export type AITaskType =
  | 'resume_extraction'
  | 'email_classification'
  | 'job_parsing'
  | 'qualification_analysis'
  | 'proactive_discovery'
  | 'career_insights'
  | 'health_probe';

export type RequiredModelCapability = 'pdf' | 'structuredJson' | 'googleSearch';

// Verified active Gemini catalog (never includes deprecated 1.5/2.0/pro models)
const BASE_MODEL_CATALOG: AIModelDefinition[] = [
  {
    id: 'gemini-4-hydrogen',
    displayName: 'Gemini 4 Flash (Hydrogen)',
    tier: 'flash',
    supportsPdf: true,
    supportsStructuredJson: true,
    supportsGoogleSearch: true,
    inputCostPer1MTokensUsd: 0.15,
    outputCostPer1MTokensUsd: 0.6,
  },
  {
    id: 'gemini-3.5-flash-lite',
    displayName: 'Gemini 3.5 Flash-Lite',
    tier: 'flash-lite',
    supportsPdf: true,
    supportsStructuredJson: true,
    supportsGoogleSearch: true,
    inputCostPer1MTokensUsd: 0.075,
    outputCostPer1MTokensUsd: 0.3,
  },
  {
    id: 'gemini-4-neon',
    displayName: 'Gemini 4 Pro (Neon)',
    tier: 'pro',
    supportsPdf: true,
    supportsStructuredJson: true,
    supportsGoogleSearch: true,
    inputCostPer1MTokensUsd: 1.25,
    outputCostPer1MTokensUsd: 5.0,
  },
];

const ROUTINE_TASKS = new Set<AITaskType>([
  'email_classification',
  'job_parsing',
  'health_probe',
]);

let runtimeConfig: AIModelConfig = {
  autoSelect: true,
  primaryRoutineModel: 'gemini-3.5-flash-lite',
  primaryReasoningModel: 'gemini-4-hydrogen',
  fallbackChain: ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
  updatedAt: new Date().toISOString(),
  updatedBy: 'system-default',
};

let discoveredModelIds: Set<string> | null = null;
let lastDiscoveryAt = 0;

const telemetryEvents: AITelemetrySummary['recentEvents'] = [];
const MAX_TELEMETRY_EVENTS = 150;

let cachedClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('AI service credentials are not configured on the server.');
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

export async function discoverSupportedModels(forceRefresh = false): Promise<AIModelDefinition[]> {
  const now = Date.now();
  if (!forceRefresh && discoveredModelIds && now - lastDiscoveryAt < 5 * 60_000) {
    return BASE_MODEL_CATALOG.map((m) => ({
      ...m,
      validated: discoveredModelIds!.has(m.id),
    }));
  }

  try {
    const ai = getGeminiClient();
    const pager = await ai.models.list();
    const found = new Set<string>();
    for await (const model of pager) {
      if (model.name) {
        const clean = model.name.replace(/^models\//, '');
        found.add(clean);
      }
      if (found.size > 100) break;
    }
    discoveredModelIds = found;
    lastDiscoveryAt = now;
  } catch {
    // Keep last known set or mark unverified without breaking execution
  }

  return BASE_MODEL_CATALOG.map((m) => ({
    ...m,
    validated: discoveredModelIds ? discoveredModelIds.has(m.id) : false,
  }));
}

export function getModelCatalog(): AIModelDefinition[] {
  return BASE_MODEL_CATALOG.map((m) => ({
    ...m,
    validated: discoveredModelIds ? discoveredModelIds.has(m.id) : undefined,
  }));
}

export function getModelConfig(): AIModelConfig {
  return { ...runtimeConfig, fallbackChain: [...runtimeConfig.fallbackChain] };
}

export function updateModelConfig(
  patch: Partial<Pick<AIModelConfig, 'autoSelect' | 'primaryRoutineModel' | 'primaryReasoningModel' | 'fallbackChain'>>,
  updatedBy: string,
): AIModelConfig {
  const validIds = new Set(BASE_MODEL_CATALOG.map((m) => m.id));
  const sanitizeId = (id: string | undefined, fallback: string) =>
    id && validIds.has(id) ? id : fallback;

  const fallbackChain = Array.isArray(patch.fallbackChain)
    ? patch.fallbackChain.filter((id) => validIds.has(id))
    : runtimeConfig.fallbackChain;

  runtimeConfig = {
    autoSelect: patch.autoSelect !== undefined ? Boolean(patch.autoSelect) : runtimeConfig.autoSelect,
    primaryRoutineModel: sanitizeId(patch.primaryRoutineModel, runtimeConfig.primaryRoutineModel),
    primaryReasoningModel: sanitizeId(
      patch.primaryReasoningModel,
      runtimeConfig.primaryReasoningModel,
    ),
    fallbackChain: fallbackChain.length > 0 ? fallbackChain : ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
    updatedAt: new Date().toISOString(),
    updatedBy,
  };
  return getModelConfig();
}

function modelSupportsCapabilities(
  modelId: string,
  required: RequiredModelCapability[],
): boolean {
  const def = BASE_MODEL_CATALOG.find((m) => m.id === modelId);
  if (!def) return false;
  for (const cap of required) {
    if (cap === 'pdf' && !def.supportsPdf) return false;
    if (cap === 'structuredJson' && !def.supportsStructuredJson) return false;
    if (cap === 'googleSearch' && !def.supportsGoogleSearch) return false;
  }
  return true;
}

export function selectCandidateModels(
  taskType: AITaskType,
  requiredCapabilities: RequiredModelCapability[] = [],
): string[] {
  const isRoutine = ROUTINE_TASKS.has(taskType);

  let ordered: string[];
  if (runtimeConfig.autoSelect) {
    ordered = isRoutine
      ? ['gemini-3.5-flash-lite', 'gemini-4-hydrogen']
      : ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];
  } else {
    const primary = isRoutine
      ? runtimeConfig.primaryRoutineModel
      : runtimeConfig.primaryReasoningModel;
    ordered = [primary, ...runtimeConfig.fallbackChain, 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'];
  }

  const deduped = Array.from(new Set(ordered)).filter((id) =>
    modelSupportsCapabilities(id, requiredCapabilities),
  );
  return deduped.length > 0 ? deduped : ['gemini-4-hydrogen'];
}

function extractHttpStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const errObj = error as { status?: unknown; code?: unknown; message?: string };
  if (typeof errObj.status === 'number') return errObj.status;
  if (typeof errObj.code === 'number') return errObj.code;
  const msg = String(errObj.message || '');
  const match = msg.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  return match ? Number(match[1]) : undefined;
}

function isRetryableStatus(status?: number, message = ''): boolean {
  if (status && [429, 500, 502, 503, 504].includes(status)) return true;
  const upper = message.toUpperCase();
  return (
    upper.includes('UNAVAILABLE') ||
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('DEADLINE_EXCEEDED') ||
    upper.includes('INTERNAL') ||
    upper.includes('HIGH DEMAND') ||
    upper.includes('TIMEOUT')
  );
}

function computeBackoffWithJitter(attemptIndex: number): number {
  const baseMs = 600;
  const maxMs = 4500;
  const exp = Math.min(maxMs, baseMs * Math.pow(2, attemptIndex));
  return Math.round(Math.random() * exp);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function recordTelemetry(entry: Omit<AITelemetrySummary['recentEvents'][0], 'id' | 'timestamp'>) {
  telemetryEvents.unshift({
    id: `tel_${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  });
  if (telemetryEvents.length > MAX_TELEMETRY_EVENTS) {
    telemetryEvents.length = MAX_TELEMETRY_EVENTS;
  }
}

function estimateCostUsd(modelId: string, promptTokens: number, outputTokens: number): number {
  const def = BASE_MODEL_CATALOG.find((m) => m.id === modelId) || BASE_MODEL_CATALOG[0];
  const cost =
    (promptTokens / 1_000_000) * def.inputCostPer1MTokensUsd +
    (outputTokens / 1_000_000) * def.outputCostPer1MTokensUsd;
  return Number(cost.toFixed(6));
}

export function getTelemetrySummary(): AITelemetrySummary {
  const totalRequests = telemetryEvents.length;
  const successCount = telemetryEvents.filter((e) => e.success).length;
  const failureCount = totalRequests - successCount;
  const fallbackCount = telemetryEvents.filter((e) => e.fallbackUsed).length;
  const avgLatencyMs =
    totalRequests > 0
      ? Math.round(telemetryEvents.reduce((acc, e) => acc + e.latencyMs, 0) / totalRequests)
      : 0;
  const totalTokens = telemetryEvents.reduce((acc, e) => acc + e.totalTokens, 0);
  const estimatedCostUsd = Number(
    telemetryEvents.reduce((acc, e) => acc + e.estimatedCostUsd, 0).toFixed(5),
  );

  return {
    totalRequests,
    successCount,
    failureCount,
    fallbackCount,
    avgLatencyMs,
    totalPromptTokens: Math.round(totalTokens * 0.7),
    totalOutputTokens: Math.round(totalTokens * 0.3),
    estimatedCostUsd,
    recentEvents: telemetryEvents.slice(0, 30),
  };
}

export function toFriendlyAiError(status?: number): string {
  if (status === 429) {
    return 'AI analysis demand is temporarily high. Please wait a moment and click retry.';
  }
  if (status === 500 || status === 502 || status === 503 || status === 504) {
    return 'The AI analysis service is temporarily unavailable. Your data has been preserved safely — please retry in a moment.';
  }
  if (status === 401 || status === 403) {
    return 'AI service credentials could not be authorized. Please contact your platform owner.';
  }
  return 'AI analysis could not complete right now. Existing data was preserved — please retry or edit manually.';
}

export class AiExecutionError extends Error {
  constructor(public readonly upstreamStatus: number | undefined, public readonly quotaExhausted = false) {
    super(quotaExhausted
      ? 'AI analysis quota is exhausted. Check the Google API project billing and quota before retrying.'
      : toFriendlyAiError(upstreamStatus));
    this.name = 'AiExecutionError';
  }
}

// The AI Studio proxy intercepts 403, 502, 503 and 504. Preserve quota
// failures as 429 and use JSON HTTP 500 for other upstream AI failures.
export function aiErrorResponse(error: unknown, fallback = 'AI operation failed. Please retry later.') {
  if (error instanceof AiExecutionError) {
    return {
      status: error.upstreamStatus === 429 ? 429 : 500,
      body: {
        error: error.message,
        code: error.quotaExhausted ? 'AI_QUOTA_EXHAUSTED' :
          error.upstreamStatus === 429 ? 'AI_RATE_LIMITED' :
          error.upstreamStatus === 401 || error.upstreamStatus === 403 ? 'AI_CONFIGURATION_ERROR' : 'AI_UNAVAILABLE',
        ...(error.upstreamStatus !== undefined ? { upstreamStatus: error.upstreamStatus } : {}),
      },
    };
  }
  return { status: 500, body: { error: fallback, code: 'AI_OPERATION_FAILED' } };
}

export async function executeWithModelFallback<T>(options: {
  taskType: AITaskType;
  requiredCapabilities?: RequiredModelCapability[];
  runWithModel: (modelId: string) => Promise<{
    result: T;
    promptTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  }>;
}): Promise<{ result: T; modelUsed: string; fallbackUsed: boolean }> {
  const candidates = selectCandidateModels(
    options.taskType,
    options.requiredCapabilities || [],
  );
  const primaryModel = candidates[0];
  let lastStatus: number | undefined;
  const maxRetriesPerModel = 2;

  for (let mIdx = 0; mIdx < candidates.length; mIdx += 1) {
    const modelId = candidates[mIdx];
    const fallbackUsed = mIdx > 0;

    for (let attempt = 0; attempt <= maxRetriesPerModel; attempt += 1) {
      const start = Date.now();
      try {
        const exec = await options.runWithModel(modelId);
        const latencyMs = Date.now() - start;
        const promptTokens = exec.promptTokens ?? 0;
        const outputTokens = exec.outputTokens ?? 0;
        const totalTokens = exec.totalTokens ?? promptTokens + outputTokens;

        recordTelemetry({
          taskType: options.taskType,
          modelRequested: primaryModel,
          modelUsed: modelId,
          success: true,
          fallbackUsed,
          latencyMs,
          statusCode: 200,
          totalTokens,
          estimatedCostUsd: estimateCostUsd(modelId, promptTokens, outputTokens),
        });

        return {
          result: exec.result,
          modelUsed: modelId,
          fallbackUsed,
        };
      } catch (error) {
        const latencyMs = Date.now() - start;
        const status = extractHttpStatus(error);
        const rawMsg = error instanceof Error ? error.message : String(error);
        lastStatus = status ?? lastStatus;

        recordTelemetry({
          taskType: options.taskType,
          modelRequested: primaryModel,
          modelUsed: modelId,
          success: false,
          fallbackUsed,
          latencyMs,
          statusCode: status,
          totalTokens: 0,
          estimatedCostUsd: 0,
        });

        // Explicit project quota exhaustion is not a transient model failure.
        if (status === 429 && /exceeded your current quota|check your plan and billing|quota.*(?:limit|exhausted)/i.test(rawMsg)) {
          throw new AiExecutionError(429, true);
        }
        const retryable = isRetryableStatus(status, rawMsg);
        if (!retryable) {
          throw new AiExecutionError(status);
        }

        if (attempt < maxRetriesPerModel) {
          await sleep(computeBackoffWithJitter(attempt));
        }
      }
    }
  }

  throw new AiExecutionError(lastStatus ?? 503);
}

export async function testModelAvailability(modelId: string): Promise<{
  modelId: string;
  available: boolean;
  latencyMs: number;
  message: string;
}> {
  const valid = BASE_MODEL_CATALOG.some((m) => m.id === modelId);
  if (!valid) {
    return {
      modelId,
      available: false,
      latencyMs: 0,
      message: 'Model is not in the supported ApplyAIN catalog.',
    };
  }

  const start = Date.now();
  try {
    const ai = getGeminiClient();
    const res = await ai.models.generateContent({
      model: modelId,
      contents: 'Reply with OK.',
    });
    const latencyMs = Date.now() - start;
    return {
      modelId,
      available: Boolean(res.text),
      latencyMs,
      message: `Responded in ${latencyMs}ms`,
    };
  } catch (error) {
    const latencyMs = Date.now() - start;
    const status = extractHttpStatus(error);
    return {
      modelId,
      available: false,
      latencyMs,
      message: toFriendlyAiError(status),
    };
  }
}
