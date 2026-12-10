import dns from 'dns/promises';
import net from 'net';
import {
  generateStructuredJson,
  ThinkingLevel,
  Type,
  wrapUntrustedBlock,
} from './geminiClient.ts';
import type {
  EducationCategory,
  JobRecord,
  WorkArrangement,
} from '../../src/types/applyain.ts';

export interface DiscoveredJobPayload {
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

export interface DiscoveryConnector {
  id: string;
  label: string;
  fetchJobs(queryOrBoard: string): Promise<DiscoveredJobPayload[]>;
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (normalized.startsWith('fe80')) return true;
    if (normalized.startsWith('::ffff:')) {
      return isPrivateIp(normalized.slice('::ffff:'.length));
    }
    return false;
  }
  return true;
}

export async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Please enter a valid http:// or https:// job posting URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are permitted.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('Private or internal network URLs are not permitted.');
  }

  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw new Error('Private IP addresses are not permitted.');
    }
  } else {
    const addresses = await dns.lookup(hostname, { all: true });
    if (!addresses.length || addresses.some((entry) => isPrivateIp(entry.address))) {
      throw new Error('Target hostname resolves to a restricted network address.');
    }
  }

  return parsed;
}

function stripHtmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

const JOB_PARSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    employer: { type: Type.STRING },
    title: { type: Type.STRING },
    location: { type: Type.STRING },
    workArrangement: { type: Type.STRING },
    salaryDisclosed: { type: Type.BOOLEAN },
    salaryMin: { type: Type.NUMBER },
    salaryMax: { type: Type.NUMBER },
    salaryCurrency: { type: Type.STRING },
    description: { type: Type.STRING },
    requiredQualifications: { type: Type.ARRAY, items: { type: Type.STRING } },
    preferredQualifications: { type: Type.ARRAY, items: { type: Type.STRING } },
    educationRequirements: { type: Type.STRING },
    educationCategory: { type: Type.STRING },
    requisitionId: { type: Type.STRING },
    isExpired: { type: Type.BOOLEAN },
  },
  required: [
    'employer',
    'title',
    'location',
    'workArrangement',
    'salaryDisclosed',
    'salaryMin',
    'salaryMax',
    'salaryCurrency',
    'description',
    'requiredQualifications',
    'preferredQualifications',
    'educationRequirements',
    'educationCategory',
    'requisitionId',
    'isExpired',
  ],
};

interface RawParsedJob {
  employer: string;
  title: string;
  location: string;
  workArrangement: string;
  salaryDisclosed: boolean;
  salaryMin: number;
  salaryMax: number;
  salaryCurrency: string;
  description: string;
  requiredQualifications: string[];
  preferredQualifications: string[];
  educationRequirements: string;
  educationCategory: string;
  requisitionId: string;
  isExpired: boolean;
}

function normalizeWorkArrangement(val: string): WorkArrangement {
  const lower = val.toLowerCase();
  if (lower.includes('remote')) return 'Remote';
  if (lower.includes('hybrid')) return 'Hybrid';
  if (lower.includes('on-site') || lower.includes('onsite') || lower.includes('in-person')) {
    return 'On-site';
  }
  return 'Unspecified';
}

function normalizeEducationCategory(val: string): EducationCategory {
  if (val === 'mandatory' || val === 'preferred' || val === 'equivalent_experience') {
    return val;
  }
  return 'unspecified';
}

export async function parseJobContentWithGemini(options: {
  rawText: string;
  applicationUrl: string;
  originalSource: string;
  employerHint?: string;
  titleHint?: string;
}): Promise<DiscoveredJobPayload> {
  const parsed = await generateStructuredJson<RawParsedJob>({
    systemInstruction: `You are a factual job posting parser for ApplyAIN.
Extract ONLY facts explicitly stated in the provided job posting text.
STRICT ANTI-FABRICATION RULES:
1. NEVER invent salary ranges. Set salaryDisclosed=false and salaryMin=0, salaryMax=0 unless an explicit salary or compensation range is stated.
2. NEVER invent employer name, job title, qualifications, or education requirements.
3. Classify educationCategory strictly as one of:
   - "mandatory": degree/credential is strictly required with no equivalent alternative
   - "preferred": degree is preferred or nice-to-have
   - "equivalent_experience": degree OR equivalent practical experience is accepted
   - "unspecified": no education requirement mentioned
4. Set workArrangement to one of: "Remote", "Hybrid", "On-site", "Unspecified".
5. Set isExpired=true ONLY if the posting explicitly says the role is closed, filled, or no longer accepting applications.`,
    contents: `Parse the following job posting.\nApplication URL: ${options.applicationUrl}\nEmployer hint: ${options.employerHint || 'None'}\nTitle hint: ${options.titleHint || 'None'}\n\n${wrapUntrustedBlock('job_posting', options.rawText, 24000)}`,
    responseSchema: JOB_PARSE_SCHEMA,
    thinkingLevel: ThinkingLevel.LOW,
  });

  const now = new Date().toISOString();

  return {
    employer: (parsed.employer || options.employerHint || 'Unknown Employer').slice(0, 180),
    title: (parsed.title || options.titleHint || 'Untitled Role').slice(0, 200),
    location: (parsed.location || 'Unspecified').slice(0, 180),
    workArrangement: normalizeWorkArrangement(parsed.workArrangement || ''),
    salaryDisclosed: Boolean(parsed.salaryDisclosed),
    salaryMin: parsed.salaryDisclosed && parsed.salaryMin > 0 ? parsed.salaryMin : undefined,
    salaryMax: parsed.salaryDisclosed && parsed.salaryMax > 0 ? parsed.salaryMax : undefined,
    salaryCurrency: parsed.salaryDisclosed ? (parsed.salaryCurrency || 'USD').slice(0, 10) : undefined,
    description: (parsed.description || options.rawText).slice(0, 25000),
    requiredQualifications: (parsed.requiredQualifications || []).slice(0, 40),
    preferredQualifications: (parsed.preferredQualifications || []).slice(0, 40),
    educationRequirements: (parsed.educationRequirements || 'Not specified').slice(0, 1000),
    educationCategory: normalizeEducationCategory(parsed.educationCategory || ''),
    applicationUrl: options.applicationUrl.slice(0, 2048),
    originalSource: options.originalSource.slice(0, 160),
    requisitionId: parsed.requisitionId ? parsed.requisitionId.slice(0, 80) : undefined,
    dateDiscovered: now,
    dateLastVerified: now,
    isExpired: Boolean(parsed.isExpired),
  };
}

export async function importJobFromUrl(rawUrl: string): Promise<DiscoveredJobPayload> {
  const safeUrl = await assertSafePublicUrl(rawUrl);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);

  try {
    const response = await fetch(safeUrl.toString(), {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'ApplyAIN-JobDiscovery/1.0',
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9',
      },
    });

    if (response.status === 404 || response.status === 410) {
      throw new Error(`The job posting returned HTTP ${response.status} (likely expired or removed).`);
    }

    if (!response.ok) {
      throw new Error(
        `Employer site returned HTTP ${response.status}. Some job boards block automated fetches — you can paste the job description directly instead.`,
      );
    }

    const html = await response.text();
    const plainText = stripHtmlToText(html);
    if (plainText.length < 80) {
      throw new Error(
        'Could not extract sufficient job posting text from that URL (it may require JavaScript rendering). Paste the posting text manually to parse it accurately.',
      );
    }

    return await parseJobContentWithGemini({
      rawText: plainText,
      applicationUrl: safeUrl.toString(),
      originalSource: `Manual URL (${safeUrl.hostname})`,
    });
  } finally {
    clearTimeout(timeout);
  }
}

export async function verifyJobUrlStatus(rawUrl: string): Promise<{
  verifiedAt: string;
  isExpired: boolean;
  postingStatus: 'Active' | 'Expired' | 'Closed' | 'Unverified';
  httpStatus: number | null;
  note: string;
}> {
  const verifiedAt = new Date().toISOString();
  if (!rawUrl) {
    return {
      verifiedAt,
      isExpired: false,
      postingStatus: 'Unverified',
      httpStatus: null,
      note: 'No application URL recorded to verify.',
    };
  }

  const safeUrl = await assertSafePublicUrl(rawUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);

  try {
    const response = await fetch(safeUrl.toString(), {
      method: 'GET',
      signal: controller.signal,
      headers: { 'User-Agent': 'ApplyAIN-LinkVerifier/1.0' },
    });

    if (response.status === 404 || response.status === 410) {
      return {
        verifiedAt,
        isExpired: true,
        postingStatus: 'Expired',
        httpStatus: response.status,
        note: `Posting returned HTTP ${response.status} and appears closed or removed.`,
      };
    }

    if (response.status === 429 || response.status >= 500) {
      return {
        verifiedAt,
        isExpired: false,
        postingStatus: 'Unverified',
        httpStatus: response.status,
        note: `Source returned temporary HTTP ${response.status}. Posting retained as Unverified.`,
      };
    }

    const body = (await response.text()).slice(0, 60000).toLowerCase();
    const closedSignals = [
      'no longer accepting applications',
      'this position has been filled',
      'job posting has expired',
      'this job is no longer available',
    ];
    const matchedSignal = closedSignals.find((s) => body.includes(s));

    return {
      verifiedAt,
      isExpired: Boolean(matchedSignal),
      postingStatus: matchedSignal ? 'Closed' : response.ok ? 'Active' : 'Unverified',
      httpStatus: response.status,
      note: matchedSignal
        ? `Detected closure notice ("${matchedSignal}").`
        : `Verified live HTTP ${response.status} response.`,
    };
  } catch (error) {
    return {
      verifiedAt,
      isExpired: false,
      postingStatus: 'Unverified',
      httpStatus: null,
      note:
        error instanceof Error
          ? `Verification check could not complete (${error.message}).`
          : 'Verification check inconclusive.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function findDuplicateJobId(
  candidate: Pick<DiscoveredJobPayload, 'employer' | 'title' | 'applicationUrl' | 'requisitionId'>,
  existingJobs: JobRecord[],
): string | null {
  const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, '');
  const candUrl = candidate.applicationUrl.trim().toLowerCase();
  const candEmpTitle = `${norm(candidate.employer)}::${norm(candidate.title)}`;

  for (const job of existingJobs) {
    if (candUrl && job.applicationUrl.trim().toLowerCase() === candUrl) {
      return job.id;
    }
    if (
      candidate.requisitionId &&
      job.requisitionId &&
      candidate.requisitionId.toLowerCase() === job.requisitionId.toLowerCase() &&
      norm(candidate.employer) === norm(job.employer)
    ) {
      return job.id;
    }
    if (`${norm(job.employer)}::${norm(job.title)}` === candEmpTitle) {
      return job.id;
    }
  }
  return null;
}

// Live Public Job Board Connectors (Greenhouse & Lever public read-only JSON endpoints)
export const GreenhouseConnector: DiscoveryConnector = {
  id: 'greenhouse',
  label: 'Greenhouse Public Board API',
  async fetchJobs(boardToken: string): Promise<DiscoveredJobPayload[]> {
    const slug = boardToken.trim().toLowerCase();
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(slug)) {
      throw new Error('Board identifier must contain only letters, numbers, hyphens, or underscores.');
    }

    const endpoint = `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`;
    const res = await fetch(endpoint, { headers: { Accept: 'application/json' } });
    if (!res.ok) {
      throw new Error(`Greenhouse board "${slug}" returned HTTP ${res.status}. Verify the company board slug.`);
    }

    const data = (await res.json()) as {
      jobs?: Array<{
        id: number;
        title: string;
        absolute_url: string;
        location?: { name?: string };
        content?: string;
        updated_at?: string;
      }>;
    };

    const now = new Date().toISOString();
    const rawJobs = (data.jobs || []).slice(0, 12);
    return rawJobs.map((item) => {
      const plain = stripHtmlToText(item.content || '');
      const loc = item.location?.name || 'Unspecified';
      const arrangement = normalizeWorkArrangement(`${item.title} ${loc} ${plain.slice(0, 500)}`);
      return {
        employer: slug.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        title: (item.title || 'Untitled Role').slice(0, 200),
        location: loc.slice(0, 180),
        workArrangement: arrangement,
        salaryDisclosed: false,
        description: plain.slice(0, 25000),
        requiredQualifications: [],
        preferredQualifications: [],
        educationRequirements: 'Review full job description for education details.',
        educationCategory: 'unspecified',
        applicationUrl: item.absolute_url || '',
        originalSource: `Greenhouse Public API (${slug})`,
        requisitionId: String(item.id),
        dateDiscovered: now,
        dateLastVerified: now,
        isExpired: false,
      };
    });
  },
};

export const LeverConnector: DiscoveryConnector = {
  id: 'lever',
  label: 'Lever Public Postings API',
  async fetchJobs(companySlug: string): Promise<DiscoveredJobPayload[]> {
    const slug = companySlug.trim().toLowerCase();
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(slug)) {
      throw new Error('Company identifier must contain only letters, numbers, hyphens, or underscores.');
    }

    const endpoint = `https://api.lever.co/v0/postings/${slug}?mode=json`;
    const res = await fetch(endpoint, { headers: { Accept: 'application/json' } });
    if (!res.ok) {
      throw new Error(`Lever board "${slug}" returned HTTP ${res.status}. Verify the company board slug.`);
    }

    const data = (await res.json()) as Array<{
      id: string;
      text: string;
      hostedUrl: string;
      workplaceType?: string;
      categories?: { location?: string; commitment?: string; team?: string };
      descriptionPlain?: string;
      lists?: Array<{ text: string; content: string }>;
      salaryRange?: { min?: number; max?: number; currency?: string };
    }>;

    const now = new Date().toISOString();
    return (Array.isArray(data) ? data : []).slice(0, 12).map((item) => {
      const loc = item.categories?.location || 'Unspecified';
      const arrangement = normalizeWorkArrangement(
        `${item.workplaceType || ''} ${loc} ${item.text}`,
      );
      const listSections = (item.lists || [])
        .map((l) => `${l.text}: ${stripHtmlToText(l.content)}`)
        .join('\n');
      const fullDescription = [item.descriptionPlain || '', listSections]
        .filter(Boolean)
        .join('\n\n')
        .slice(0, 25000);

      const hasSalary = Boolean(
        item.salaryRange && (item.salaryRange.min || item.salaryRange.max),
      );

      return {
        employer: slug.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        title: (item.text || 'Untitled Role').slice(0, 200),
        location: loc.slice(0, 180),
        workArrangement: arrangement,
        salaryDisclosed: hasSalary,
        salaryMin: hasSalary ? item.salaryRange?.min : undefined,
        salaryMax: hasSalary ? item.salaryRange?.max : undefined,
        salaryCurrency: hasSalary ? item.salaryRange?.currency || 'USD' : undefined,
        description: fullDescription,
        requiredQualifications: [],
        preferredQualifications: [],
        educationRequirements: 'Review job posting details for education criteria.',
        educationCategory: 'unspecified',
        applicationUrl: item.hostedUrl || '',
        originalSource: `Lever Public API (${slug})`,
        requisitionId: item.id,
        dateDiscovered: now,
        dateLastVerified: now,
        isExpired: false,
      };
    });
  },
};

export const DISCOVERY_CONNECTORS: Record<string, DiscoveryConnector> = {
  greenhouse: GreenhouseConnector,
  lever: LeverConnector,
};
