import {
  generateSearchGroundedText,
  generateStructuredJson,
  ThinkingLevel,
  Type,
} from './geminiClient.ts';
import {
  assertSafePublicUrl,
  parseJobContentWithGemini,
  type DiscoveredJobPayload,
} from './jobDiscovery.ts';
import { evaluateJobQualification } from './qualificationEngine.ts';
import type {
  CandidateProfile,
  CareerPreferencesMap,
  JobRecord,
  PostingAvailabilityStatus,
  QualificationAnalysis,
} from '../../src/types/applyain.ts';

export interface ProactiveDiscoveryResultItem {
  job: DiscoveredJobPayload & {
    postingUrl: string;
    postingStatus: PostingAvailabilityStatus;
    verificationNote: string;
    additionalSources: string[];
    isRepost: boolean;
    repostedFromJobId?: string;
    employmentType: string;
    postingDate?: string;
  };
  qualification: QualificationAnalysis;
  bucket: 'qualified' | 'review_required' | 'restriction_conflict';
}

export interface ProactiveDiscoveryOutcome {
  queriesExecuted: string[];
  sourcesUsed: string[];
  discoveredCount: number;
  qualifiedCount: number;
  reviewRequiredCount: number;
  duplicateExcludedCount: number;
  restrictionExcludedCount: number;
  expiredCount: number;
  sourceFailureCount: number;
  consolidatedDuplicates: Array<{ existingJobId: string; newSource: string }>;
  leads: ProactiveDiscoveryResultItem[];
  modelUsed: string;
}

const AGGREGATOR_DOMAINS = new Set([
  'indeed.com',
  'ziprecruiter.com',
  'glassdoor.com',
  'monster.com',
  'simplyhired.com',
  'jooble.org',
  'talent.com',
  'linkedin.com',
]);

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'gh_src',
  'source',
  'ref',
  'trk',
  'fbclid',
  'gclid',
]);

export function canonicalizeJobUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    for (const key of Array.from(u.searchParams.keys())) {
      if (TRACKING_PARAMS.has(key.toLowerCase())) {
        u.searchParams.delete(key);
      }
    }
    u.hash = '';
    const str = u.toString();
    return str.endsWith('/') ? str.slice(0, -1) : str;
  } catch {
    return rawUrl.trim();
  }
}

function isDirectEmployerDomain(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    for (const agg of AGGREGATOR_DOMAINS) {
      if (host === agg || host.endsWith(`.${agg}`)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

function tokenizeForSimilarity(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3);
  return new Set(words.slice(0, 120));
}

function computeJaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union > 0 ? intersection / union : 0;
}

export function analyzeDuplicateOrRepost(
  candidate: {
    employer: string;
    title: string;
    location: string;
    applicationUrl: string;
    requisitionId?: string;
    description: string;
    postingDate?: string;
  },
  existingJobs: JobRecord[],
): {
  kind: 'unique' | 'duplicate' | 'repost';
  matchedJob?: JobRecord;
} {
  const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, '');
  const candCanonUrl = canonicalizeJobUrl(candidate.applicationUrl);
  const candEmp = norm(candidate.employer);
  const candTitle = norm(candidate.title);
  const candLoc = norm(candidate.location);
  const candDescTokens = tokenizeForSimilarity(candidate.description);

  const TERMINAL_OR_ACTIVE_APPLICATION = new Set([
    'Applied',
    'Under review',
    'Assessment requested',
    'Interview requested',
    'Interview scheduled',
    'Rejected',
    'Offer received',
    'Withdrawn',
    'Not interested',
  ]);

  for (const existing of existingJobs) {
    const exUrl = canonicalizeJobUrl(existing.applicationUrl || existing.postingUrl || '');
    if (candCanonUrl && exUrl && candCanonUrl === exUrl) {
      return { kind: 'duplicate', matchedJob: existing };
    }

    const sameEmp = candEmp && norm(existing.employer) === candEmp;
    const sameReq =
      Boolean(candidate.requisitionId) &&
      Boolean(existing.requisitionId) &&
      candidate.requisitionId!.toLowerCase() === existing.requisitionId!.toLowerCase();

    if (sameEmp && sameReq) {
      return { kind: 'duplicate', matchedJob: existing };
    }

    const sameTitle = candTitle && norm(existing.title) === candTitle;
    const sameLocation =
      !candLoc ||
      !existing.location ||
      norm(existing.location).includes(candLoc) ||
      candLoc.includes(norm(existing.location));

    if (sameEmp && sameTitle && sameLocation) {
      if (TERMINAL_OR_ACTIVE_APPLICATION.has(existing.status) && existing.requisitionId && candidate.requisitionId && existing.requisitionId !== candidate.requisitionId) {
        return { kind: 'repost', matchedJob: existing };
      }
      return { kind: 'duplicate', matchedJob: existing };
    }

    if (sameEmp && candDescTokens.size > 20) {
      const exTokens = tokenizeForSimilarity(existing.description);
      const sim = computeJaccardSimilarity(candDescTokens, exTokens);
      if (sim >= 0.72) {
        return { kind: 'duplicate', matchedJob: existing };
      }
    }
  }

  return { kind: 'unique' };
}

async function generateDiscoveryQueries(
  profile: CandidateProfile,
  preferences: CareerPreferencesMap,
  excludeHints: string[],
): Promise<string[]> {
  const schema = {
    type: Type.OBJECT,
    properties: {
      queries: { type: Type.ARRAY, items: { type: Type.STRING } },
    },
    required: ['queries'],
  };

  const result = await generateStructuredJson<{ queries: string[] }>({
    taskType: 'proactive_discovery',
    systemInstruction: `Generate 4 concise Google Search queries to find real, active job postings on employer career sites (Greenhouse, Lever, Ashby, Workday, or direct company career pages).
Include:
1. Direct queries matching target job titles, desired functions, location/remote preferences, and core technical skills.
2. At least 1 query targeting adjacent or alternative roles matching the candidate's transferable skills and leadership experience.
3. Exclude any employers listed in excludedEmployers.
4. If excludeHints are provided, vary keywords or target fresh employers/niches so new postings are surfaced.`,
    contents: JSON.stringify({
      headline: profile.headline,
      technicalSkills: profile.technicalSkills.slice(0, 15),
      transferableSkills: profile.transferableSkills.slice(0, 10),
      recentRoles: profile.employmentHistory.slice(0, 3).map((e) => e.title),
      targetJobTitles: preferences.targetJobTitles.value,
      desiredFunctions: preferences.desiredFunctions.value,
      workArrangements: preferences.workArrangements.value,
      location: preferences.geographicLocation.value,
      relocation: preferences.relocation,
      compensation: preferences.compensation,
      educationCompleted: preferences.educationCompleted,
      responsibilities: preferences.responsibilities,
      industries: preferences.industries.value,
      excludedEmployers: preferences.excludedEmployers.value,
      excludeHints: excludeHints.slice(0, 15),
    }),
    responseSchema: schema,
    thinkingLevel: ThinkingLevel.LOW,
  });

  return (result.queries || []).slice(0, 4);
}

interface SearchExtractedLead {
  employer: string;
  title: string;
  location: string;
  workArrangement: string;
  url: string;
  snippet: string;
  postingDate: string;
  salaryDisclosed: boolean;
  salaryMin: number;
  salaryMax: number;
}

function extractJsonArrayFromText(rawText: string): SearchExtractedLead[] {
  const match = rawText.match(/\[[\s\S]*\]/);
  if (!match) throw new Error('The AI search returned no readable job list. Please retry discovery.');
  try {
    const parsed = JSON.parse(match[0]) as SearchExtractedLead[];
    if (!Array.isArray(parsed)) throw new Error('Invalid list');
    return parsed;
  } catch {
    throw new Error('The AI search returned an invalid job list. Please retry discovery.');
  }
}

function stripHtmlForVerify(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function runProactiveJobDiscovery(options: {
  profile: CandidateProfile;
  preferences: CareerPreferencesMap;
  existingJobs: JobRecord[];
  maxLeads: number;
  minThreshold: number;
  searchProfileId?: string;
  searchProfileName?: string;
  isFindMore?: boolean;
}): Promise<ProactiveDiscoveryOutcome> {
  const maxLeads = Math.max(1, Math.min(20, options.maxLeads || 8));
  const excludeHints = options.isFindMore
    ? options.existingJobs.slice(0, 20).map((j) => `${j.employer} ${j.title}`)
    : [];

  const queries = await generateDiscoveryQueries(
    options.profile,
    options.preferences,
    excludeHints,
  );

  const searchPrompt = `Find real, currently open job postings matching these search queries and candidate criteria.
SEARCH QUERIES:
${queries.map((q, i) => `${i + 1}. ${q}`).join('\n')}

CANDIDATE CRITERIA:
- Target Titles: ${options.preferences.targetJobTitles.value.join(', ') || options.profile.headline || 'Open to matching roles'}
- Desired Functions: ${options.preferences.desiredFunctions.value.join(', ') || 'See profile skills'}
- Work Arrangements: ${options.preferences.workArrangements.value.join(', ') || 'Any'}
- Location: ${options.preferences.geographicLocation.value.cityRegion || options.profile.location || 'United States / Remote'}
- Excluded Employers: ${options.preferences.excludedEmployers.value.join(', ') || 'None'}
- Compensation (annual): ${JSON.stringify(options.preferences.compensation)}
- Relocation: ${JSON.stringify(options.preferences.relocation)}
- Education actually completed: ${JSON.stringify(options.preferences.educationCompleted)}
- Responsibilities preferences: ${JSON.stringify(options.preferences.responsibilities)}
- Honor the stated classifications. If open to relocation, include eligible locations beyond the current city unless another required geographic constraint prevents it. Prefer employers that explicitly accept equivalent experience when the candidate lacks a required degree. Unknown salary or education requirements need review, not invented facts.
${excludeHints.length > 0 ? `- Avoid repeating already-discovered roles: ${excludeHints.join('; ')}` : ''}

STRICT GROUNDING RULES:
1. Return ONLY real job postings actually present in Google Search results with real, exact URLs from the search results.
2. Prefer direct company career pages or ATS URLs (Greenhouse, Lever, Ashby, Workday) over job aggregators.
3. NEVER invent URLs, employers, salaries, or posting dates. If salary is not explicitly stated, set salaryDisclosed=false, salaryMin=0, salaryMax=0.
4. Output a JSON array of up to ${Math.min(18, maxLeads + 6)} objects with keys:
   employer, title, location, workArrangement, url, snippet, postingDate, salaryDisclosed, salaryMin, salaryMax.`;

  const grounded = await generateSearchGroundedText({
    taskType: 'proactive_discovery',
    systemInstruction:
      'You are ApplyAIN Proactive Job Discovery. Use Google Search to locate real, verified active job postings. Output valid JSON array only.',
    prompt: searchPrompt,
  });

  const parsedLeads = extractJsonArrayFromText(grounded.text);
  if (parsedLeads.length > 0 && grounded.groundingChunks.length === 0) {
    throw new Error('The AI search returned jobs without source citations. Retry discovery with a search-capable model.');
  }
  const chunkUrls = grounded.groundingChunks.map((c) => c.uri);
  const validGroundingSet = new Set(chunkUrls.map(canonicalizeJobUrl));

  // Merge grounding chunk URLs that weren't explicitly formatted if needed
  const candidatePool: SearchExtractedLead[] = parsedLeads
    .filter((item) => item && typeof item.url === 'string' && item.url.startsWith('http'))
    .sort((a, b) => Number(isDirectEmployerDomain(b.url)) - Number(isDirectEmployerDomain(a.url)));

  let discoveredCount = 0;
  let qualifiedCount = 0;
  let reviewRequiredCount = 0;
  let duplicateExcludedCount = 0;
  let restrictionExcludedCount = 0;
  let expiredCount = 0;
  let sourceFailureCount = 0;
  const sourcesUsedSet = new Set<string>(['Google Search Grounding']);
  const consolidatedDuplicates: Array<{ existingJobId: string; newSource: string }> = [];
  const leads: ProactiveDiscoveryResultItem[] = [];

  for (const item of candidatePool) {
    if (leads.length >= maxLeads) break;

    const canonicalUrl = canonicalizeJobUrl(item.url);
    const isInGrounding = validGroundingSet.has(canonicalUrl) || validGroundingSet.size === 0;
    if (!isInGrounding && !isDirectEmployerDomain(item.url)) {
      continue;
    }

    // Preliminary duplicate check on URL + title + employer
    const preDup = analyzeDuplicateOrRepost(
      {
        employer: item.employer || 'Unknown',
        title: item.title || 'Untitled',
        location: item.location || '',
        applicationUrl: canonicalUrl,
        description: item.snippet || '',
        postingDate: item.postingDate || undefined,
      },
      [...options.existingJobs, ...leads.map((l) => ({ ...l.job, id: l.job.applicationUrl } as unknown as JobRecord))],
    );

    if (preDup.kind === 'duplicate') {
      duplicateExcludedCount += 1;
      if (preDup.matchedJob) {
        const host = (() => {
          try {
            return new URL(canonicalUrl).hostname;
          } catch {
            return 'Search Grounding';
          }
        })();
        consolidatedDuplicates.push({
          existingJobId: preDup.matchedJob.id,
          newSource: host,
        });
      }
      continue;
    }

    // Verify source URL safely
    let postingStatus: PostingAvailabilityStatus = 'Unverified';
    let verificationNote = 'Discovered via Google Search grounding.';
    let fullPayload: DiscoveredJobPayload | null = null;
    const nowIso = new Date().toISOString();

    try {
      const safeUrl = await assertSafePublicUrl(canonicalUrl);
      sourcesUsedSet.add(safeUrl.hostname);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      try {
        const resp = await fetch(safeUrl.toString(), {
          signal: controller.signal,
          redirect: 'manual',
          headers: {
            'User-Agent': 'ApplyAIN-JobDiscovery/1.0',
            Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9',
          },
        });

        if (resp.status === 404 || resp.status === 410) {
          expiredCount += 1;
          continue;
        }

        if (resp.status === 429 || resp.status >= 500) {
          sourceFailureCount += 1;
          postingStatus = 'Unverified';
          verificationNote = `Temporary source status HTTP ${resp.status}; retained without marking closed.`;
        } else if (resp.ok) {
          const text = stripHtmlForVerify(await resp.text());
          const lower = text.toLowerCase();
          if (
            lower.includes('no longer accepting applications') ||
            lower.includes('position has been filled')
          ) {
            expiredCount += 1;
            continue;
          }

          if (text.length >= 120) {
            fullPayload = await parseJobContentWithGemini({
              rawText: text.slice(0, 22000),
              applicationUrl: safeUrl.toString(),
              originalSource: `Employer / Grounded (${safeUrl.hostname})`,
              employerHint: item.employer,
              titleHint: item.title,
            });
            postingStatus = fullPayload.isExpired ? 'Expired' : 'Active';
            verificationNote = `Verified live source HTTP ${resp.status}.`;
          }
        } else {
          sourceFailureCount += 1;
          postingStatus = 'Unverified';
          verificationNote = `Source returned HTTP ${resp.status}; open link directly to verify.`;
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      sourceFailureCount += 1;
      postingStatus = 'Unverified';
      verificationNote = 'Automated fetch could not verify page; search-grounded metadata retained.';
    }

    if (fullPayload?.isExpired) {
      expiredCount += 1;
      continue;
    }

    const assembledJob: ProactiveDiscoveryResultItem['job'] = fullPayload
      ? {
          ...fullPayload,
          postingUrl: canonicalUrl,
          postingStatus,
          verificationNote,
          additionalSources: [],
          isRepost: preDup.kind === 'repost',
          repostedFromJobId: preDup.kind === 'repost' ? preDup.matchedJob?.id : undefined,
          employmentType: 'Unspecified',
          postingDate: item.postingDate || undefined,
        }
      : {
          employer: (item.employer || 'Unknown Employer').slice(0, 180),
          title: (item.title || 'Untitled Role').slice(0, 200),
          location: (item.location || 'Unspecified').slice(0, 180),
          workArrangement:
            item.workArrangement === 'Remote' ||
            item.workArrangement === 'Hybrid' ||
            item.workArrangement === 'On-site'
              ? item.workArrangement
              : 'Unspecified',
          salaryDisclosed: Boolean(item.salaryDisclosed && (item.salaryMin || item.salaryMax)),
          salaryMin: item.salaryDisclosed && item.salaryMin > 0 ? item.salaryMin : undefined,
          salaryMax: item.salaryDisclosed && item.salaryMax > 0 ? item.salaryMax : undefined,
          salaryCurrency: item.salaryDisclosed ? 'USD' : undefined,
          description: (item.snippet || 'See employer career page for complete posting details.').slice(
            0,
            25000,
          ),
          requiredQualifications: [],
          preferredQualifications: [],
          educationRequirements: 'Review full posting on employer site.',
          educationCategory: 'unspecified',
          postingUrl: canonicalUrl,
          applicationUrl: canonicalUrl,
          originalSource: `Google Search Grounding`,
          additionalSources: [],
          dateDiscovered: nowIso,
          dateLastVerified: nowIso,
          postingStatus,
          verificationNote,
          isRepost: preDup.kind === 'repost',
          repostedFromJobId: preDup.kind === 'repost' ? preDup.matchedJob?.id : undefined,
          isExpired: false,
          employmentType: 'Unspecified',
          postingDate: item.postingDate || undefined,
        };

    discoveredCount += 1;

    const qualification = await evaluateJobQualification(
      assembledJob,
      options.profile,
      options.preferences,
    );

    let bucket: ProactiveDiscoveryResultItem['bucket'] = 'review_required';
    if (!qualification.eligible || qualification.mandatoryConflicts.length > 0) {
      bucket = 'restriction_conflict';
      restrictionExcludedCount += 1;
    } else if (postingStatus === 'Active' && qualification.score >= options.minThreshold) {
      bucket = 'qualified';
      qualifiedCount += 1;
    } else {
      bucket = 'review_required';
      reviewRequiredCount += 1;
    }

    leads.push({
      job: assembledJob,
      qualification,
      bucket,
    });
  }

  return {
    queriesExecuted: queries,
    sourcesUsed: Array.from(sourcesUsedSet),
    discoveredCount,
    qualifiedCount,
    reviewRequiredCount,
    duplicateExcludedCount,
    restrictionExcludedCount,
    expiredCount,
    sourceFailureCount,
    consolidatedDuplicates,
    leads,
    modelUsed: grounded.modelUsed,
  };
}
