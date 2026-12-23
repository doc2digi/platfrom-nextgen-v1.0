import { assignedInteractionIds } from '../../../domain/src/project/videoBranching';
import { evaluatePublishedVideoCompletion, type LearnerRuntimeEvidence, type PublishedVideoManifest } from '../../../domain/src/publishing';

export function platformLearnerProgress(session: Record<string, any>, documentId: string, lessonTitle: string, manifest?: PublishedVideoManifest) {
  const evidence = session.evidence as LearnerRuntimeEvidence | undefined;
  const evaluation = manifest && evidence ? evaluatePublishedVideoCompletion(manifest, evidence) : undefined;
  const answersById = new Map<string, { isCorrect?: boolean }>();
  for (const answer of Array.isArray(session.answers) ? session.answers : []) answersById.set(String(answer.questionId), answer);
  for (const [id, attempt] of Object.entries(evidence?.interactionAttempts || {})) {
    if (attempt.completed && typeof attempt.correct === 'boolean') answersById.set(id, { isCorrect: attempt.correct });
  }
  const answers = [...answersById.values()];
  const completedCheckpoints = Object.values(session.evidence?.interactionAttempts || {})
    .filter((attempt): attempt is { completed: true; attempts?: number } =>
      Boolean(attempt && typeof attempt === 'object' && 'completed' in attempt && attempt.completed === true));

  const toTimestamp = (value: unknown) => {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string') {
      const parsed = Date.parse(value);
      return Number.isFinite(parsed) ? parsed : 0;
    }
    return 0;
  };
  const assignedIds = manifest && evidence ? assignedInteractionIds(manifest.interactions.map(item => ({...item.payload,id:item.id})), evidence.interactionAttempts) : undefined;
  const checkpointProgress = manifest?.interactions.filter(item => item.payload.active !== false && (!assignedIds || assignedIds.has(item.id))).map(item => {
    const attempt = evidence?.interactionAttempts?.[item.id];
    const payload = item.payload as unknown as Record<string, unknown>;
    return { id:item.id, title:String(payload.question || payload.prompt || item.title || 'Checkpoint'), graded:item.rule.graded, points:item.rule.points,
      completed:Boolean(attempt?.completed), correct:typeof attempt?.correct === 'boolean' ? attempt.correct : undefined, attempts:attempt?.attempts || 0 };
  });
  const completed = evaluation ? evaluation.completed : ['passed', 'completed', 'needs review'].includes(String(session.status).toLowerCase());
  return {
    sessionId: String(session.sessionId || documentId),
    deploymentId: String(session.deploymentId || ''),
    projectId: String(session.projectId || ''),
    organizationId: String(session.orgId || ''),
    learnerId: String(session.learnerId || session.learnerUid || ''),
    lessonTitle,
    learnerName: String(session.learnerName || session.learnerEmail || 'Unknown learner'),
    learnerEmail: String(session.learnerEmail || ''),
    status: evaluation ? (evaluation.completed && evaluation.passed ? 'Passed' : evaluation.requirementsSatisfied ? 'Completed' : evaluation.completed ? 'Needs Review' : 'In Progress') : String(session.status || 'In Progress'),
    watchPercent: evaluation?.watch.percent,
    requiredWatchPercent: evaluation?.watch.requiredPercent,
    earnedPoints: evaluation?.score.earnedPoints,
    availablePoints: evaluation?.score.availablePoints,
    requiredCheckpointCount: evaluation?.interactions.requiredTotal,
    requiredCheckpointsCompleted: evaluation?.interactions.requiredCompleted,
    totalCheckpointCount: checkpointProgress?.length,
    completedCheckpointCount: checkpointProgress?.filter(item => item.completed).length,
    checkpointProgress,
    scoreFinal: Boolean(evaluation && evaluation.score.gradedTotal > 0 && evaluation.score.gradedCompleted === evaluation.score.gradedTotal),
    score: evaluation ? Math.round(evaluation.score.percent) : answers.length ? Number(session.score || 0) : 0,
    timeSpentSeconds: Number(session.timeSpentSeconds || 0),
    startedAt: toTimestamp(session.startedAt || session.createdAt),
    completedAtEstimated: !toTimestamp(session.completedAt) && completed,
    completedAt: toTimestamp(session.completedAt) || (completed ? toTimestamp(session.lastActivityAt || session.updatedAt) : 0),
    lastActivityAt: toTimestamp(session.lastActivityAt || session.updatedAt || session.startedAt || session.createdAt),
    checkpointCount: completedCheckpoints.length || answers.length,
    answerCount: answers.length,
    correctAnswerCount: answers.filter((answer: any) => answer?.isCorrect === true).length,
  };
}
