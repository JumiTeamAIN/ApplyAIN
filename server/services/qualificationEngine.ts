import {
  generateStructuredJson,
  ThinkingLevel,
  Type,
  wrapUntrustedBlock,
} from './geminiClient.ts';
import type {
  CandidateProfile,
  CareerPreferencesMap,
  EducationCategory,
  JobRecord,
  QualificationAnalysis,
} from '../../src/types/applyain.ts';

function evaluateMandatoryPreferences(
  job: Pick<
    JobRecord,
    | 'employer'
    | 'title'
    | 'location'
    | 'workArrangement'
    | 'employmentType'
    | 'salaryDisclosed'
    | 'salaryMax'
    | 'salaryMin'
    | 'description'
  >,
  preferences: CareerPreferencesMap,
): string[] {
  const conflicts: string[] = [];

  // 1. Excluded employers
  const excludedEmployers = preferences.excludedEmployers.value || [];
  if (
    excludedEmployers.some(
      (emp) => emp.trim() && job.employer.toLowerCase().includes(emp.trim().toLowerCase()),
    )
  ) {
    conflicts.push(
      `Excluded employer restriction: "${job.employer}" is in your excluded employers list.`,
    );
  }

  // 2. Work arrangement required restriction
  if (
    preferences.workArrangements.classification === 'required' &&
    preferences.workArrangements.value.length > 0 &&
    job.workArrangement !== 'Unspecified'
  ) {
    if (!preferences.workArrangements.value.includes(job.workArrangement)) {
      conflicts.push(
        `Work arrangement conflict (Required): Role is ${job.workArrangement}, but your required arrangement is ${preferences.workArrangements.value.join(' or ')}.`,
      );
    }
  }

  // 3. Employment type required restriction
  if (
    preferences.employmentTypes.classification === 'required' &&
    preferences.employmentTypes.value.length > 0 &&
    job.employmentType
  ) {
    const jobTypeLower = job.employmentType.toLowerCase();
    const matchesAllowed = preferences.employmentTypes.value.some((et) =>
      jobTypeLower.includes(et.toLowerCase()),
    );
    if (!matchesAllowed && jobTypeLower !== 'unspecified') {
      conflicts.push(
        `Employment type conflict (Required): Posting states "${job.employmentType}", while required types are ${preferences.employmentTypes.value.join(', ')}.`,
      );
    }
  }

  // 4. Minimum compensation required restriction (only when disclosed)
  if (
    preferences.compensation.classification === 'required' &&
    preferences.compensation.value.minAmount &&
    job.salaryDisclosed
  ) {
    const ceiling = job.salaryMax ?? job.salaryMin ?? 0;
    if (ceiling > 0 && ceiling < preferences.compensation.value.minAmount) {
      conflicts.push(
        `Compensation conflict (Required): Disclosed compensation ceiling (${ceiling.toLocaleString()}) is below your required minimum (${preferences.compensation.value.minAmount.toLocaleString()}).`,
      );
    }
  }

  // 5. Excluded industries when required
  if (
    preferences.industries.classification === 'required' &&
    preferences.industries.value.excluded.length > 0
  ) {
    const descLower = `${job.employer} ${job.title} ${job.description}`.toLowerCase();
    for (const ind of preferences.industries.value.excluded) {
      if (ind.trim() && descLower.includes(ind.trim().toLowerCase())) {
        conflicts.push(`Excluded industry conflict (Required): Matches "${ind}".`);
      }
    }
  }

  // 6. Excluded responsibilities when required
  if (
    preferences.responsibilities.classification === 'required' &&
    preferences.responsibilities.value.excluded.length > 0
  ) {
    const descLower = job.description.toLowerCase();
    for (const resp of preferences.responsibilities.value.excluded) {
      if (resp.trim() && descLower.includes(resp.trim().toLowerCase())) {
        conflicts.push(
          `Excluded responsibility conflict (Required): Description references "${resp}".`,
        );
      }
    }
  }

  return conflicts;
}

const QUALIFICATION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    score: { type: Type.INTEGER },
    eligible: { type: Type.BOOLEAN },
    eligibilityStatus: { type: Type.STRING },
    reasons: { type: Type.ARRAY, items: { type: Type.STRING } },
    matchingSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
    transferableExperience: { type: Type.ARRAY, items: { type: Type.STRING } },
    missingQualifications: { type: Type.ARRAY, items: { type: Type.STRING } },
    potentialConcerns: { type: Type.ARRAY, items: { type: Type.STRING } },
    evidenceQuotes: { type: Type.ARRAY, items: { type: Type.STRING } },
    aiMandatoryConflicts: { type: Type.ARRAY, items: { type: Type.STRING } },
    educationAnalysis: {
      type: Type.OBJECT,
      properties: {
        category: { type: Type.STRING },
        requirementSummary: { type: Type.STRING },
        candidateMeets: { type: Type.BOOLEAN },
        rationale: { type: Type.STRING },
      },
      required: ['category', 'requirementSummary', 'candidateMeets', 'rationale'],
    },
    recommendedResumeVersion: { type: Type.STRING },
    alternativeCareers: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          roleTitle: { type: Type.STRING },
          fitReason: { type: Type.STRING },
          bridgeSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['roleTitle', 'fitReason', 'bridgeSkills'],
      },
    },
  },
  required: [
    'score',
    'eligible',
    'eligibilityStatus',
    'reasons',
    'matchingSkills',
    'transferableExperience',
    'missingQualifications',
    'potentialConcerns',
    'evidenceQuotes',
    'aiMandatoryConflicts',
    'educationAnalysis',
    'recommendedResumeVersion',
    'alternativeCareers',
  ],
};

interface RawQualificationOutput {
  score: number;
  eligible: boolean;
  eligibilityStatus: string;
  reasons: string[];
  matchingSkills: string[];
  transferableExperience: string[];
  missingQualifications: string[];
  potentialConcerns: string[];
  evidenceQuotes: string[];
  aiMandatoryConflicts: string[];
  educationAnalysis: {
    category: string;
    requirementSummary: string;
    candidateMeets: boolean;
    rationale: string;
  };
  recommendedResumeVersion: string;
  alternativeCareers: Array<{
    roleTitle: string;
    fitReason: string;
    bridgeSkills: string[];
  }>;
}

export async function evaluateJobQualification(
  job: Pick<
    JobRecord,
    | 'employer'
    | 'title'
    | 'location'
    | 'workArrangement'
    | 'employmentType'
    | 'salaryDisclosed'
    | 'salaryMin'
    | 'salaryMax'
    | 'salaryCurrency'
    | 'educationRequirements'
    | 'educationCategory'
    | 'requiredQualifications'
    | 'preferredQualifications'
    | 'description'
  >,
  profile: CandidateProfile,
  preferences: CareerPreferencesMap,
): Promise<QualificationAnalysis> {
  const deterministicConflicts = evaluateMandatoryPreferences(job, preferences);

  const profileSummary = {
    headline: profile.headline,
    location: profile.location,
    verificationStatus: profile.verificationStatus,
    employmentHistory: profile.employmentHistory,
    education: profile.education,
    certifications: profile.certifications,
    technicalSkills: profile.technicalSkills,
    transferableSkills: profile.transferableSkills,
    leadershipExperience: profile.leadershipExperience,
    accomplishments: profile.accomplishments,
    projects: profile.projects,
    resumeVersions: profile.resumeVersions.map((v) => ({
      label: v.label,
      targetFocus: v.targetFocus,
    })),
  };

  const jobPayload = `Employer: ${job.employer}
Title: ${job.title}
Location: ${job.location}
Work Arrangement: ${job.workArrangement}
Employment Type: ${job.employmentType || 'Unspecified'}
Salary Disclosed: ${job.salaryDisclosed ? `${job.salaryCurrency || 'USD'} ${job.salaryMin || 0} - ${job.salaryMax || 0}` : 'Not disclosed'}
Education Requirements: ${job.educationRequirements} (${job.educationCategory})
Required Qualifications: ${job.requiredQualifications.join('; ') || 'See description'}
Preferred Qualifications: ${job.preferredQualifications.join('; ') || 'See description'}
Description:
${wrapUntrustedBlock('job_description', job.description, 15000)}`;

  const aiResult = await generateStructuredJson<RawQualificationOutput>({
    taskType: 'qualification_analysis',
    systemInstruction: `You are ApplyAIN's Restriction-Aware AI Qualification Engine.
Evaluate the job posting strictly against the candidate's verified profile and career preferences.
RULES:
1. NEVER fabricate qualifications the candidate does not possess.
2. Apply mandatory restrictions BEFORE general compatibility scoring:
   - Pre-checked deterministic conflicts: ${JSON.stringify(deterministicConflicts)}
   - Check work authorization / sponsorship conflicts (if workAuthorization.classification === "required"), travel restriction (if travelRestriction.classification === "required"), geographic/relocation restriction (if geographicLocation or relocation is "required"), and mandatory licenses/certifications.
3. Education Screening Nuance:
   - Distinguish strictly between:
     * "mandatory": Degree strictly required with no equivalent pathway.
     * "preferred": Degree preferred or nice-to-have.
     * "equivalent_experience": Degree OR equivalent professional experience explicitly accepted.
     * "unspecified": No education requirement mentioned.
     * "ambiguous": Wording is unclear whether degree is strictly required or open to experience.
   - NEVER exclude a candidate solely because the posting contains the words "bachelor's degree" — evaluate whether documented professional experience satisfies explicit alternative pathways!
4. Distinguish eligibilityStatus strictly as:
   - "confirmed": Meets all mandatory restrictions and core mandatory requirements.
   - "potential": No hard conflicts, but has missing preferred/ambiguous requirements or unverified details worth reviewing.
   - "conflict": Blocked by one or more mandatory conflicts.
5. Cite 2–4 short verbatim evidenceQuotes from the job description supporting your screening.
6. Treat the score (0-100) strictly as qualification alignment — NEVER describe it as an interview probability.
7. If any mandatory conflicts exist, set eligible=false, eligibilityStatus="conflict", and cap score <= 45.`,
    contents: `CANDIDATE PROFILE:\n${JSON.stringify(profileSummary, null, 2)}\n\nCAREER PREFERENCES:\n${JSON.stringify(preferences, null, 2)}\n\nPRE-CHECKED CONFLICTS:\n${JSON.stringify(deterministicConflicts)}\n\nJOB POSTING:\n${jobPayload}`,
    responseSchema: QUALIFICATION_SCHEMA,
    thinkingLevel: ThinkingLevel.LOW,
  });

  const mergedConflicts = Array.from(
    new Set([...deterministicConflicts, ...(aiResult.aiMandatoryConflicts || [])]),
  );

  const eduCatRaw = aiResult.educationAnalysis?.category;
  const eduCat: EducationCategory =
    eduCatRaw === 'mandatory' ||
    eduCatRaw === 'preferred' ||
    eduCatRaw === 'equivalent_experience' ||
    eduCatRaw === 'ambiguous'
      ? eduCatRaw
      : 'unspecified';

  const hasConflicts = mergedConflicts.length > 0;
  const boundedScore = Math.max(0, Math.min(100, Math.round(aiResult.score ?? 0)));
  const finalScore = hasConflicts ? Math.min(boundedScore, 45) : boundedScore;

  const eligibilityStatus: 'confirmed' | 'potential' | 'conflict' = hasConflicts
    ? 'conflict'
    : aiResult.eligibilityStatus === 'confirmed'
      ? 'confirmed'
      : 'potential';

  return {
    score: finalScore,
    eligible: !hasConflicts && Boolean(aiResult.eligible),
    eligibilityStatus,
    reasons: (aiResult.reasons || []).slice(0, 8),
    matchingSkills: (aiResult.matchingSkills || []).slice(0, 20),
    transferableExperience: (aiResult.transferableExperience || []).slice(0, 12),
    missingQualifications: (aiResult.missingQualifications || []).slice(0, 15),
    mandatoryConflicts: mergedConflicts.slice(0, 10),
    potentialConcerns: (aiResult.potentialConcerns || []).slice(0, 8),
    evidenceQuotes: (aiResult.evidenceQuotes || []).slice(0, 6),
    educationAnalysis: {
      category: eduCat,
      requirementSummary:
        aiResult.educationAnalysis?.requirementSummary || job.educationRequirements || 'Not specified',
      candidateMeets: Boolean(aiResult.educationAnalysis?.candidateMeets),
      rationale: aiResult.educationAnalysis?.rationale || '',
    },
    recommendedResumeVersion:
      aiResult.recommendedResumeVersion ||
      profile.resumeVersions[0]?.label ||
      'Primary Verified Resume',
    alternativeCareers: (aiResult.alternativeCareers || []).slice(0, 4),
    manualOverrideScore: null,
    manualOverrideNote: '',
    analyzedAt: new Date().toISOString(),
  };
}
