import { createHash } from 'node:crypto';
import type { Express } from 'express';
import { adminFirestore } from '../../packages/infrastructure/src/server/firebaseRuntime';
import { requireAuthenticatedUser, isAuthTokenError, authErrorStatus } from '../../packages/infrastructure/src/server/auth';
import { gradeAssessmentResponses } from '../../packages/infrastructure/src/server/assessmentScoring';
import { consumeSharedRateLimit } from '../../packages/infrastructure/src/server/aiSharedStore';
import { verifyAIAppCheck } from '../../packages/infrastructure/src/server/aiAppCheck';
import { AIProtectionError } from '../../packages/infrastructure/src/server/aiProtection';
import type { AdvancedAssessmentQuestion } from '../../packages/domain/src/project/types';
import { studioPageForViewer } from './studioSharing';
import { validId } from '../../packages/domain/src/course/courseModel';
import {
  assessmentFromFields, questionsOf, type AssessmentResult, type AssessmentState, type QuestionFeedback, type WrittenQuestion,
} from '../../packages/runtimes/learning/src/writtenAssessmentModel';

type Submission = {
  result: AssessmentResult; responses: Record<string, string>; queue: string[];
  cursor: number; hints: string[]; revisions: (QuestionFeedback & { response: string; hintUsed: boolean })[];
};
const key = (items: string[]) => createHash('sha256').update(JSON.stringify(items)).digest('hex');
function failure(status: number, message: string): never { throw Object.assign(new Error(message), { status }); }
export function scoreState(submission: Submission | undefined, questions: WrittenQuestion[]): AssessmentState {
  if (!submission) return {};
  const next = questions.find(question => question.id === submission.queue[submission.cursor]);
  const hintUsed = next ? submission.hints.includes(next.id) : false;
  return {
    result: submission.result,
    revision: next && { id: next.id, prompt: next.revisionPrompt || next.prompt, marks: next.marks,
      count: submission.queue.length, index: submission.cursor + 1, hintUsed, hintAvailable: !!next.hint,
      ...(hintUsed && { hint: next.hint }) },
    previous: submission.revisions.at(-1),
    complete: !next,
  };
}
async function score(questions: WrittenQuestion[], answers: Record<string, string>, uid: string, revision = false) {
  const mapped: AdvancedAssessmentQuestion[] = questions.map(question => ({
    id: question.id, type: 'short-answer', question: revision && question.revisionPrompt ? question.revisionPrompt : question.prompt,
    rubric: question.rubric,
    modelAnswer: [question.modelAnswer, ...question.acceptableAnswers].join('\n'),
  }));
  const grades = await gradeAssessmentResponses(mapped, answers, uid);
  return questions.map(question => ({
    id: question.id, marks: question.marks,
    earned: Math.round(grades[question.id].fraction * question.marks * 100) / 100,
    modelAnswer: question.modelAnswer, feedback: grades[question.id].feedback || 'Review the model answer.',
  }));
}
function answersFor(raw: unknown, questions: WrittenQuestion[]) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) failure(400, 'Provide question responses.');
  const responses = raw as Record<string, unknown>;
  return Object.fromEntries(questions.map(question => {
    const submitted = Object.hasOwn(responses, question.id) ? responses[question.id] : '';
    if (typeof submitted !== 'string' || submitted.length > 1800) failure(400, 'Each answer must be 1800 characters or fewer.');
    return [question.id, submitted.trim()];
  }));
}
export function registerStudioAssessments(app: Express) {
  app.all('/api/studio/assessment', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const actor = await requireAuthenticatedUser(req);
      const input = req.method === 'GET' ? req.query : req.body ?? {};
      const { authorId, courseId, pageId, blockId } = input;
      if (![authorId, courseId, pageId, blockId].every(id => typeof id === 'string' && validId(id)))
        return res.status(400).json({ message: 'Invalid assessment reference.' });
      const found = await studioPageForViewer(actor, authorId, courseId, pageId);
      const block = found?.page.blocks.find(item => item.id === blockId && item.kind === 'assessment');
      if (!block) return res.status(404).json({ message: 'Assessment unavailable for this account.' });
      let assessment: ReturnType<typeof assessmentFromFields>;
      try { assessment = assessmentFromFields(block.fields); }
      catch { return res.status(409).json({ message: 'The assessment is still being prepared.' }); }
      const questions = questionsOf(assessment);
      const ref = adminFirestore.collection('academyAssessmentAttempts')
        .doc(key([authorId, courseId, pageId, blockId, actor.uid, JSON.stringify(assessment)]));
      const current = (await ref.get()).data() as Submission | undefined;
      if (req.method === 'GET') return res.json(scoreState(current, questions));
      if (req.method !== 'POST') return res.sendStatus(405);
      if (input.action === 'submit') {
        if (current) return res.json(scoreState(current, questions));
        const responses = answersFor(input.answers, questions);
        await verifyAIAppCheck(req);
        if (!await consumeSharedRateLimit('studio-assessment:' + actor.uid, 8)) failure(429, 'Please wait before submitting again.');
        const feedback = await score(questions, responses, actor.uid);
        const result = { earned: Math.round(feedback.reduce((sum, item) => sum + item.earned, 0) * 100) / 100,
          total: assessment.totalMarks, questions: feedback };
        const attempt: Submission = { result, responses, queue: feedback.filter(item => item.earned < item.marks).map(item => item.id),
          cursor: 0, hints: [], revisions: [] };
        const saved = await adminFirestore.runTransaction(async transaction => {
          const existing = (await transaction.get(ref)).data() as Submission | undefined;
          if (existing) return existing;
          transaction.create(ref, { ...attempt, learnerUid: actor.uid, authorId, courseId, pageId, blockId, submittedAt: Date.now() });
          return attempt;
        });
        return res.json(scoreState(saved, questions));
      }
      const next = current && questions.find(question => question.id === current.queue[current.cursor]);
      if (!current || !next || input.questionId !== next.id) failure(409, 'Reload to see the current revision question.');
      if (input.action === 'hint') {
        if (!next.hint) failure(400, 'There is no hint for this question.');
        const saved = await adminFirestore.runTransaction(async transaction => {
          const latest = (await transaction.get(ref)).data() as Submission | undefined;
          if (!latest || latest.queue[latest.cursor] !== next.id) failure(409, 'Reload to see the current revision question.');
          const hintSet = [...new Set([...latest.hints, next.id])];
          transaction.update(ref, { hints: hintSet });
          return { ...latest, hints: hintSet };
        });
        return res.json(scoreState(saved, questions));
      }
      if (input.action !== 'revise') failure(400, 'Choose a valid assessment action.');
      const responses = answersFor({ [next.id]: input.answer }, [next]);
      if (!responses[next.id]) failure(400, 'Write an answer before continuing.');
      await verifyAIAppCheck(req);
      if (!await consumeSharedRateLimit('studio-assessment:' + actor.uid, 8)) failure(429, 'Please wait before submitting again.');
      const [feedback] = await score([next], responses, actor.uid, true);
      const saved = await adminFirestore.runTransaction(async transaction => {
        const latest = (await transaction.get(ref)).data() as Submission | undefined;
        if (!latest || latest.queue[latest.cursor] !== next.id) failure(409, 'Reload to see the current revision question.');
        const nextState = { ...latest, cursor: latest.cursor + 1,
          revisions: [...latest.revisions, { ...feedback, response: responses[next.id], hintUsed: latest.hints.includes(next.id) }] };
        transaction.update(ref, { cursor: nextState.cursor, revisions: nextState.revisions });
        return nextState;
      });
      return res.json(scoreState(saved, questions));
    } catch (error) {
      if (isAuthTokenError(error) || typeof error === 'object' && error && 'code' in error && String(error.code).startsWith('auth/'))
        return res.status(isAuthTokenError(error) ? authErrorStatus(error) : 401).json({ message: 'Sign in with a verified account.' });
      const problem = error as Error & { status?: number };
      if (error instanceof AIProtectionError || problem.status && [400, 404, 409, 429].includes(problem.status))
        return res.status(problem.status!).json({ message: problem.message });
      return res.status(503).json({ message: 'Assessment feedback is temporarily unavailable. Try again.' });
    }
  });
}
