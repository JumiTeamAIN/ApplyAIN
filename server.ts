import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { requireAuth } from './server/middleware/auth.ts';
import type { AuthenticatedRequest } from './server/middleware/auth.ts';
import {
  ALLOWED_RESUME_MIME_TYPES,
  deleteAllUserStorage,
  deleteUserResume,
  readUserResume,
  saveUserResume,
} from './server/services/resumeStorage.ts';
import { parseResumeBuffer } from './server/services/resumeParser.ts';
import {
  DISCOVERY_CONNECTORS,
  findDuplicateJobId,
  importJobFromUrl,
  parseJobContentWithGemini,
  verifyJobUrlStatus,
} from './server/services/jobDiscovery.ts';
import { evaluateJobQualification } from './server/services/qualificationEngine.ts';
import {
  classifyAndMatchEmail,
  GMAIL_INTEGRATION_BLUEPRINT,
} from './server/services/emailIntelligence.ts';
import { generateStructuredJson, ThinkingLevel, Type } from './server/services/geminiClient.ts';
import type {
  CandidateProfile,
  CareerPreferencesMap,
  JobRecord,
} from './src/types/applyain.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 8 * 1024 * 1024, // 8 MB max resume upload
    files: 1,
  },
});

function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Health & integration status (no secrets exposed)
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'ApplyAIN',
      gmailIntegration: GMAIL_INTEGRATION_BLUEPRINT,
    });
  });

  // 1. Resume Upload + Gemini Extraction + Private Storage (Authenticated Owner Only)
  app.post(
    '/api/resume/upload',
    requireAuth,
    upload.single('resume'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const uid = req.authUser!.uid;
        const file = req.file;
        if (!file) {
          res.status(400).json({ error: 'Please select a PDF or DOCX resume file.' });
          return;
        }
        if (!ALLOWED_RESUME_MIME_TYPES.has(file.mimetype)) {
          res.status(400).json({ error: 'Only PDF and DOCX files are supported.' });
          return;
        }

        const stored = await saveUserResume(uid, file.originalname, file.mimetype, file.buffer);
        res.json({ storage: stored });
      } catch (error) {
        res.status(500).json({ error: 'Could not save resume. Please try again.' });
      }
    },
  );

  // Extract an already uploaded resume; owner identity comes from verified auth.
  app.post('/api/resume/extract', requireAuth, async (req: AuthenticatedRequest, res) => {
    const uid = req.authUser!.uid;
    const key = req.body?.storageKey;
    if (typeof key !== 'string' || !/^[a-f0-9-]+\.(pdf|docx)$/.test(key)) {
      res.status(400).json({ error: 'Invalid resume reference.' });
      return;
    }
    let stored: Awaited<ReturnType<typeof readUserResume>>;
    try {
      stored = await readUserResume(uid, key);
    } catch {
      res.status(404).json({ error: 'Resume file is unavailable. Please upload it again.' });
      return;
    }
    try {
      const mimeType = stored.ext === '.pdf' ? 'application/pdf' :
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      const extracted = await parseResumeBuffer(stored.buffer, mimeType);
      res.json({ extracted });
    } catch {
      res.status(503).json({ error: 'Resume analysis could not complete. Retry analysis or enter your profile manually.' });
    }
  });

  // Download own stored resume
  app.get('/api/resume/download/:storageKey', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const uid = req.authUser!.uid;
      const storageKey = String(req.params.storageKey || '');
      const { buffer, ext } = await readUserResume(uid, storageKey);

      res.setHeader(
        'Content-Type',
        ext === '.pdf'
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      );
      res.setHeader('Content-Disposition', `attachment; filename="resume${ext}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buffer);
    } catch {
      res.status(404).json({ error: 'Stored resume file not found.' });
    }
  });

  // Delete own stored resume
  app.delete('/api/resume/:storageKey', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const uid = req.authUser!.uid;
      const storageKey = String(req.params.storageKey || '');
      await deleteUserResume(uid, storageKey);
      res.json({ deleted: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to delete resume.';
      res.status(400).json({ error: message });
    }
  });

  // Delete all private server-side files during account deletion
  app.delete('/api/account/storage', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const uid = req.authUser!.uid;
      await deleteAllUserStorage(uid);
      res.json({ purged: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to purge user files.';
      res.status(500).json({ error: message });
    }
  });

  // 2. Job Discovery: Manual URL Import / Manual Text Parse / Live Board Connectors / Link Verify
  app.post('/api/discovery/import-url', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { url, existingJobs } = req.body as {
        url?: string;
        existingJobs?: JobRecord[];
      };
      if (!url || typeof url !== 'string') {
        res.status(400).json({ error: 'Job URL is required.' });
        return;
      }

      const job = await importJobFromUrl(url);
      const duplicateOfJobId = findDuplicateJobId(job, Array.isArray(existingJobs) ? existingJobs : []);
      res.json({
        job,
        isDuplicate: Boolean(duplicateOfJobId),
        duplicateOfJobId,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to import job URL.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/discovery/parse-text', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { rawText, applicationUrl, employerHint, titleHint, existingJobs } = req.body as {
        rawText?: string;
        applicationUrl?: string;
        employerHint?: string;
        titleHint?: string;
        existingJobs?: JobRecord[];
      };
      if (!rawText || typeof rawText !== 'string' || rawText.trim().length < 40) {
        res.status(400).json({ error: 'Please paste at least 40 characters of the job posting.' });
        return;
      }

      const job = await parseJobContentWithGemini({
        rawText,
        applicationUrl: typeof applicationUrl === 'string' ? applicationUrl : '',
        originalSource: 'Manual Posting Entry',
        employerHint,
        titleHint,
      });
      const duplicateOfJobId = findDuplicateJobId(job, Array.isArray(existingJobs) ? existingJobs : []);
      res.json({
        job,
        isDuplicate: Boolean(duplicateOfJobId),
        duplicateOfJobId,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to parse job description.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/discovery/connector', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { connectorId, boardSlug, existingJobs } = req.body as {
        connectorId?: string;
        boardSlug?: string;
        existingJobs?: JobRecord[];
      };
      const connector = connectorId ? DISCOVERY_CONNECTORS[connectorId] : undefined;
      if (!connector) {
        res.status(400).json({ error: 'Unsupported job board connector.' });
        return;
      }
      if (!boardSlug || typeof boardSlug !== 'string') {
        res.status(400).json({ error: 'Employer board slug is required.' });
        return;
      }

      const jobs = await connector.fetchJobs(boardSlug);
      const existing = Array.isArray(existingJobs) ? existingJobs : [];
      const enriched = jobs.map((job) => {
        const duplicateOfJobId = findDuplicateJobId(job, existing);
        return {
          job,
          isDuplicate: Boolean(duplicateOfJobId),
          duplicateOfJobId,
        };
      });
      res.json({ connector: connector.label, results: enriched });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Discovery connector failed.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/discovery/verify-url', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { url } = req.body as { url?: string };
      const result = await verifyJobUrlStatus(typeof url === 'string' ? url : '');
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Verification failed.';
      res.status(400).json({ error: message });
    }
  });

  // 3. AI Qualification Engine
  app.post('/api/ai/qualify-job', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { job, profile, preferences } = req.body as {
        job?: JobRecord;
        profile?: CandidateProfile;
        preferences?: CareerPreferencesMap;
      };
      if (!job || !profile || !preferences) {
        res.status(400).json({ error: 'Job, candidate profile, and preferences are required.' });
        return;
      }
      const analysis = await evaluateJobQualification(job, profile, preferences);
      res.json({ analysis });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Qualification evaluation failed.';
      res.status(500).json({ error: message });
    }
  });

  // 4. Recruitment Email Intelligence
  app.post('/api/ai/classify-email', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { subject, senderEmail, bodyText, jobs } = req.body as {
        subject?: string;
        senderEmail?: string;
        bodyText?: string;
        jobs?: JobRecord[];
      };
      if (!subject || !senderEmail || !bodyText) {
        res.status(400).json({ error: 'Email subject, sender, and body are required.' });
        return;
      }
      const result = await classifyAndMatchEmail({
        subject,
        senderEmail,
        bodyText,
        jobs: Array.isArray(jobs) ? jobs : [],
      });
      res.json({ result });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Email classification failed.';
      res.status(500).json({ error: message });
    }
  });

  // 5. Evidence-based Career Insights & Analytics Recommendations
  app.post('/api/ai/career-insights', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { metricsSummary } = req.body as { metricsSummary?: Record<string, unknown> };
      if (!metricsSummary) {
        res.status(400).json({ error: 'Metrics summary is required.' });
        return;
      }

      const insights = await generateStructuredJson<{
        insights: Array<{
          title: string;
          recommendation: string;
          evidenceLevel: 'sufficient' | 'insufficient_sample' | 'preliminary';
          caveat: string;
        }>;
      }>({
        systemInstruction: `You are ApplyAIN's Career Analytics advisor.
Provide evidence-based career insights strictly grounded in the provided numeric metrics.
CRITICAL HONESTY RULE:
- If total submitted applications < 10 or category counts < 5, you MUST mark evidenceLevel as "insufficient_sample" or "preliminary" and explicitly state in caveat that the sample size is too small for statistical certainty.
- Never invent benchmarks or fabricate response rates.`,
        contents: `CANDIDATE PIPELINE METRICS:\n${JSON.stringify(metricsSummary, null, 2)}`,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            insights: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  recommendation: { type: Type.STRING },
                  evidenceLevel: { type: Type.STRING },
                  caveat: { type: Type.STRING },
                },
                required: ['title', 'recommendation', 'evidenceLevel', 'caveat'],
              },
            },
          },
          required: ['insights'],
        },
        thinkingLevel: ThinkingLevel.LOW,
      });

      res.json(insights);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to generate insights.';
      res.status(500).json({ error: message });
    }
  });

  return app;
}

async function startServer() {
  const app = createApp();

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ApplyAIN server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ApplyAIN server:', err);
  process.exit(1);
});
