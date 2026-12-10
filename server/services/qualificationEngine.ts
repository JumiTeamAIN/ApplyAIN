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
    'employer' | 'title' | 'location' | 'workArrangement' | 'salaryDisclosed' | 'salaryMax' | 'salaryMin' | 'description'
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

  // 3. Minimum compensation required restriction (only when disclosed)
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

  // 4. Excluded industries when required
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

  // 5. Excluded responsibilities when required
  if (
    preferences.responsibilities.classification === 'required' &&
    preferences.responsibilities.value.excluded.length > 0
  ) {
    const descLower = job.description.toLowerCase();
    for (const resp of preferences.responsibilities.value.excluded) {
      if (resp.trim() && descLower.includes(resp.trim().toLowerCase())) {
        conflicts.push(`Excluded responsibility conflict (Required): Description references "${resp}".`);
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
    reasons: { type: Type.ARRAY, items: { type: Type.STRING } },
    matchingSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
    transferableExperience: { type: Type.ARRAY, items: { type: Type.STRING } },
    missingQualifications: { type: Type.ARRAY, items: { type: Type.STRING } },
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
    'reasons',
    'matchingSkills',
    'transferableExperience',
    'missingQualifications',
    'aiMandatoryConflicts',
    'educationAnalysis',
    'recommendedResumeVersion',
    'alternativeCareers',
  ],
};

interface RawQualificationOutput {
  score: number;
  eligible: boolean;
  reasons: string[];
  matchingSkills: string[];
  transferableExperience: string[];
  missingQualifications: string[];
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
  job: JobRecord,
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
Salary Disclosed: ${job.salaryDisclosed ? `${job.salaryCurrency || 'USD'} ${job.salaryMin || 0} - ${job.salaryMax || 0}` : 'Not disclosed'}
Education Requirements: ${job.educationRequirements} (${job.educationCategory})
Required Qualifications: ${job.requiredQualifications.join('; ') || 'See description'}
Preferred Qualifications: ${job.preferredQualifications.join('; ') || 'See description'}
Description:
${wrapUntrustedBlock('job_description', job.description, 15000)}`;

  const aiResult = await generateStructuredJson<RawQualificationOutput>({
    systemInstruction: `You are ApplyAIN's AI Qualification Engine.
Evaluate the job posting strictly against the candidate's verified profile and career preferences.
RULES:
1. NEVER fabricate qualifications the candidate does not possess.
2. Apply mandatory restrictions BEFORE general compatibility scoring:
   - Check deterministic conflicts already detected: ${JSON.stringify(deterministicConflicts)}
   - Check work authorization / sponsorship conflicts (if workAuthorization.classification === "required"), travel restriction (if travelRestriction.classification === "required"), mandatory certification or mandatory education conflicts.
3. Education Analysis: classify strictly into "mandatory", "preferred", "equivalent_experience", or "unspecified", and evaluate whether the candidate's actual education or experience satisfies it.
4. Recommend the best matching resume version label from the candidate's resumeVersions (or "General Verified Resume" if none).
5. Suggest 2–3 realistic alternative career opportunities or adjacent role titles based on the candidate's transferable skills.
6. If any mandatory conflicts exist, set eligible=false and cap score <= 45 so conflicts are clearly surfaced.`,
    contents: `CANDIDATE PROFILE:\n${JSON.stringify(profileSummary, null, 2)}\n\nCAREER PREFERENCES:\n${JSON.stringify(preferences, null, 2)}\n\nPRE-CHECKED CONFLICTS:\n${JSON.stringify(deterministicConflicts)}\n\nJOB POSTING:\n${jobPayload}`,
    responseSchema: QUALIFICATION_SCHEMA,
    thinkingLevel: ThinkingLevel.MEDIUM,
  });

  const mergedConflicts = Array.from(
    new Set([...deterministicConflicts, ...(aiResult.aiMandatoryConflicts || [])]),
  );

  const eduCatRaw = aiResult.educationAnalysis?.category;
  const eduCat: EducationCategory =
    eduCatRaw === 'mandatory' ||
    eduCatRaw === 'preferred' ||
    eduCatRaw === 'equivalent_experience'
      ? eduCatRaw
      : 'unspecified';

  const hasConflicts = mergedConflicts.length > 0;
  const boundedScore = Math.max(0, Math.min(100, Math.round(aiResult.score ?? 0)));
  const finalScore = hasConflicts ? Math.min(boundedScore, 45) : boundedScore;

  return {
    score: finalScore,
    eligible: !hasConflicts && Boolean(aiResult.eligible),
    reasons: (aiResult.reasons || []).slice(0, 8),
    matchingSkills: (aiResult.matchingSkills || []).slice(0, 20),
    transferableExperience: (aiResult.transferableExperience || []).slice(0, 12),
    missingQualifications: (aiResult.missingQualifications || []).slice(0, 15),
    mandatoryConflicts: mergedConflicts.slice(0, 10),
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
