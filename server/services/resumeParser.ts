import crypto from 'crypto';
import mammoth from 'mammoth';
import {
  generateStructuredJson,
  ThinkingLevel,
  Type,
  wrapUntrustedBlock,
} from './geminiClient.ts';
import type {
  EducationItem,
  EmploymentItem,
  ProjectItem,
} from '../../src/types/applyain.ts';

export interface ExtractedResumeData {
  fullName: string;
  headline: string;
  location: string;
  summary: string;
  employmentHistory: EmploymentItem[];
  education: EducationItem[];
  certifications: string[];
  technicalSkills: string[];
  transferableSkills: string[];
  leadershipExperience: string[];
  accomplishments: string[];
  projects: ProjectItem[];
}

interface RawExtractedResume {
  fullName: string;
  headline: string;
  location: string;
  summary: string;
  employmentHistory: Array<{
    company: string;
    title: string;
    startDate: string;
    endDate: string;
    current: boolean;
    location: string;
    highlights: string[];
  }>;
  education: Array<{
    institution: string;
    degree: string;
    fieldOfStudy: string;
    graduationDate: string;
    honors: string;
  }>;
  certifications: string[];
  technicalSkills: string[];
  transferableSkills: string[];
  leadershipExperience: string[];
  accomplishments: string[];
  projects: Array<{
    name: string;
    role: string;
    summary: string;
    technologies: string[];
  }>;
}

const RESUME_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    fullName: { type: Type.STRING },
    headline: { type: Type.STRING },
    location: { type: Type.STRING },
    summary: { type: Type.STRING },
    employmentHistory: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          company: { type: Type.STRING },
          title: { type: Type.STRING },
          startDate: { type: Type.STRING },
          endDate: { type: Type.STRING },
          current: { type: Type.BOOLEAN },
          location: { type: Type.STRING },
          highlights: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['company', 'title', 'startDate', 'endDate', 'current', 'location', 'highlights'],
      },
    },
    education: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          institution: { type: Type.STRING },
          degree: { type: Type.STRING },
          fieldOfStudy: { type: Type.STRING },
          graduationDate: { type: Type.STRING },
          honors: { type: Type.STRING },
        },
        required: ['institution', 'degree', 'fieldOfStudy', 'graduationDate', 'honors'],
      },
    },
    certifications: { type: Type.ARRAY, items: { type: Type.STRING } },
    technicalSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
    transferableSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
    leadershipExperience: { type: Type.ARRAY, items: { type: Type.STRING } },
    accomplishments: { type: Type.ARRAY, items: { type: Type.STRING } },
    projects: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          role: { type: Type.STRING },
          summary: { type: Type.STRING },
          technologies: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['name', 'role', 'summary', 'technologies'],
      },
    },
  },
  required: [
    'fullName',
    'headline',
    'location',
    'summary',
    'employmentHistory',
    'education',
    'certifications',
    'technicalSkills',
    'transferableSkills',
    'leadershipExperience',
    'accomplishments',
    'projects',
  ],
};

const RESUME_SYSTEM_INSTRUCTION = `You are a precision resume extraction parser for ApplyAIN.
Extract ONLY factual information explicitly present in the candidate's resume document.
CRITICAL INTEGRITY RULES:
1. NEVER fabricate, infer, or embellish qualifications, degrees, certifications, employers, job titles, dates, or metrics.
2. If a field is not stated in the resume, return an empty string "" or empty array [].
3. Distinguish technical skills (tools, languages, frameworks, platforms) from transferable skills (stakeholder communication, cross-functional alignment, mentoring, strategic planning).
4. Extract leadership experience and notable accomplishments only when explicitly supported by resume statements.`;

export async function parseResumeBuffer(
  buffer: Buffer,
  mimeType: string,
): Promise<ExtractedResumeData> {
  let raw: RawExtractedResume;

  if (mimeType === 'application/pdf') {
    raw = await generateStructuredJson<RawExtractedResume>({
      systemInstruction: RESUME_SYSTEM_INSTRUCTION,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'application/pdf',
              data: buffer.toString('base64'),
            },
          },
          {
            text: 'Extract all candidate profile details strictly from the attached PDF resume into the JSON schema.',
          },
        ],
      },
      responseSchema: RESUME_RESPONSE_SCHEMA,
      thinkingLevel: ThinkingLevel.MEDIUM,
    });
  } else if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const docxResult = await mammoth.extractRawText({ buffer });
    const extractedText = docxResult.value?.trim() || '';
    if (!extractedText) {
      throw new Error('Could not extract readable text from the uploaded DOCX file.');
    }

    raw = await generateStructuredJson<RawExtractedResume>({
      systemInstruction: RESUME_SYSTEM_INSTRUCTION,
      contents: `Extract all candidate profile details strictly from the following DOCX resume text:\n\n${wrapUntrustedBlock('resume_text', extractedText, 35000)}`,
      responseSchema: RESUME_RESPONSE_SCHEMA,
      thinkingLevel: ThinkingLevel.MEDIUM,
    });
  } else {
    throw new Error('Unsupported resume format. Upload a PDF or DOCX file.');
  }

  return {
    fullName: (raw.fullName || '').slice(0, 120),
    headline: (raw.headline || '').slice(0, 200),
    location: (raw.location || '').slice(0, 160),
    summary: (raw.summary || '').slice(0, 4000),
    employmentHistory: (raw.employmentHistory || []).slice(0, 30).map((item) => ({
      id: `emp_${crypto.randomUUID().slice(0, 8)}`,
      company: item.company || '',
      title: item.title || '',
      startDate: item.startDate || '',
      endDate: item.endDate || '',
      current: Boolean(item.current),
      location: item.location || '',
      highlights: (item.highlights || []).slice(0, 12),
    })),
    education: (raw.education || []).slice(0, 20).map((edu) => ({
      id: `edu_${crypto.randomUUID().slice(0, 8)}`,
      institution: edu.institution || '',
      degree: edu.degree || '',
      fieldOfStudy: edu.fieldOfStudy || '',
      graduationDate: edu.graduationDate || '',
      honors: edu.honors || '',
    })),
    certifications: (raw.certifications || []).slice(0, 30),
    technicalSkills: (raw.technicalSkills || []).slice(0, 80),
    transferableSkills: (raw.transferableSkills || []).slice(0, 50),
    leadershipExperience: (raw.leadershipExperience || []).slice(0, 25),
    accomplishments: (raw.accomplishments || []).slice(0, 30),
    projects: (raw.projects || []).slice(0, 30).map((proj) => ({
      id: `proj_${crypto.randomUUID().slice(0, 8)}`,
      name: proj.name || '',
      role: proj.role || '',
      summary: proj.summary || '',
      technologies: (proj.technologies || []).slice(0, 15),
    })),
  };
}
