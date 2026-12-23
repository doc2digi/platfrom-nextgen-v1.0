import { verifyAIAppCheck } from './aiAppCheck';
import { AIProtectionError, protectAI, requireCreatorProject } from './aiProtection';
import type { Express } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { adminFirestore } from './firebaseRuntime';
import { requireAuthenticatedUser, isAuthTokenError, authErrorStatus } from './auth';
import { consumeSharedRateLimit } from './aiSharedStore';
import { beginIndividualGeneration, finishIndividualGeneration } from './aiIndividualGeneration';
import { getGeminiApiKey } from './aiRuntime';
import { normalizeTranscript } from './aiInteractionHelpers';
import { timelineChunks } from './aiGenerationJobs';
import { generateAssessmentBatch, assessmentQuestionKey } from './aiAssessmentGeneration';
import type { CertificationQuestion, BloomLevel } from '../../../domain/src/project/types';

export function registerAssessmentRegenerationRoutes(app: Express) {
  app.post('/api/regenerate-assessment-question', async (req, res) => {
    let reservation: Awaited<ReturnType<typeof beginIndividualGeneration>> | undefined;
    try {
      const actor = await requireAuthenticatedUser(req);
      await verifyAIAppCheck(req);
      if (!await consumeSharedRateLimit(`assessment-regenerate:${actor.uid}`, 10)) return res.status(429).json({ error: 'Please wait before regenerating another question.' });
      const projectId = String(req.body?.projectId || '');
      const questionId = String(req.body?.questionId || '');
      if (!projectId || projectId.includes('/') || !questionId) return res.status(400).json({ error: 'Choose a saved assessment question.' });
      const project = await requireCreatorProject(actor, projectId);
      if (!project || project.creatorId !== actor.uid) return res.status(404).json({ error: 'Project not found.' });
      const questions = (project.publishing?.certification?.questions || []) as CertificationQuestion[];
      const original = questions.find(question => question.id === questionId);
      if (!original) return res.status(404).json({ error: 'Question not found. Wait for your changes to save.' });
      if (!original.objectiveText?.trim()) return res.status(422).json({ error: 'Add a learning objective and save this question before regenerating it.' });
      const chunks = timelineChunks(normalizeTranscript(project.transcript));
      if (!chunks.length) return res.status(422).json({ error: 'Add lesson captions before regenerating a question.' });
      const terms = new Set(`${original.question} ${original.objectiveText}`.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []);
      const chunk = chunks.map(chunk => ({ chunk, score: [...new Set(chunk.transcript.flatMap(segment => segment.text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []))].filter(word => terms.has(word)).length })).sort((a, b) => b.score - a.score)[0].chunk;
      const apiKey = getGeminiApiKey();
      const hash = createHash('sha256').update(JSON.stringify({ projectId, original, chunk })).digest('hex');
      reservation = await beginIndividualGeneration(actor, String(req.headers['idempotency-key'] || randomUUID()).slice(0, 150), hash, 1);
      if (reservation.result) return res.json(reservation.result);
      const ai = protectAI(new GoogleGenAI({ apiKey, httpOptions: { timeout: 25_000 } }), actor.uid);
      const generated = await generateAssessmentBatch(ai, chunk, [{ type: original.type, objectiveId: original.objectiveId || `objective-${original.id}`, objective: original.objectiveText, bloomLevel: (original.bloomLevel || 'understand') as BloomLevel }], { title: project.title, difficulty: original.difficulty || 'intermediate', existingQuestions: [...questions.map(question => question.question), ...(project.interactions || []).map((item: any) => item.question).filter(Boolean)] }, reservation.id, 0);
      const replacement = generated.questions[0];
      if (!replacement || questions.some(question => assessmentQuestionKey(question.question) === assessmentQuestionKey(replacement.question))) throw new Error('AI repeated an existing question. Please try again.');
      const candidate = { ...replacement, id: original.id, objectiveId: original.objectiveId || `objective-${original.id}`, objectiveText: original.objectiveText, bloomLevel: original.bloomLevel || 'understand', difficulty: original.difficulty || 'intermediate', points: original.points || 1 };
      return res.json(await finishIndividualGeneration(reservation.id, reservation.lease, { original, candidate, creditsCost: 1 }));
    } catch (error: any) {
      if (reservation && !reservation.result) await finishIndividualGeneration(reservation.id, reservation.lease, undefined, error.message).catch(() => {});
      const code = error.message || 'Unable to regenerate this question.';
      const status = error instanceof AIProtectionError ? error.status : isAuthTokenError(error) ? authErrorStatus(error) : ['INSUFFICIENT_CREDITS', 'MEMBER_CREDIT_LIMIT_REACHED', 'MEMBER_CREDIT_NOT_ALLOCATED'].includes(code) ? 402 : code === 'IDEMPOTENCY_KEY_CONFLICT' ? 400 : ['GENERATION_IN_PROGRESS', 'GENERATION_FAILED'].includes(code) ? 409 : 500;
      return res.status(status).json({ error: code, message: code === 'GENERATION_FAILED' ? 'The previous request failed and its credits were released. Try again.' : code === 'GENERATION_IN_PROGRESS' ? 'This replacement is still being generated. Retry shortly.' : status === 402 ? 'Your available AI credits are insufficient for regeneration.' : code });
    }
  });
}
