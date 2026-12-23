import type { InteractionEvent } from './interactionAnalytics';
export interface LearnerSession {
  sessionId:string; deploymentId:string; projectId:string; learnerId?:string; learnerName:string; learnerEmail:string;
  lessonTitle?:string; title?:string; status:string; score?:number; scoreFinal?:boolean; timeSpentSeconds:number;
  startedAt?:number; completedAt?:number | string; completedAtEstimated?:boolean; lastActivityAt?:number;
  watchPercent?:number; requiredWatchPercent?:number; earnedPoints?:number; availablePoints?:number;
  requiredCheckpointCount?:number; requiredCheckpointsCompleted?:number; totalCheckpointCount?:number; completedCheckpointCount?:number;
  checkpointProgress?: {id:string; title:string; graded:boolean; points:number; completed:boolean; correct?:boolean; attempts:number}[];
}
export const learnerIdentity = (session:LearnerSession) => session.learnerId || session.learnerEmail?.toLowerCase() || `session:${session.sessionId}`;
export const lessonIdentity = (session:LearnerSession) => session.projectId || session.deploymentId || session.sessionId;
export const lessonComplete = (session:LearnerSession) => ['completed','passed'].includes(session.status.toLowerCase());
export function learnerGroups(sessions:LearnerSession[]) {
  const groups = new Map<string, LearnerSession[]>();
  for (const session of sessions) { const key=learnerIdentity(session); const group=groups.get(key) || []; group.push(session); groups.set(key,group); }
  return [...groups.entries()].map(([key, records]) => {
    const lessons = new Map<string,LearnerSession[]>();
    for (const session of records) { const key=lessonIdentity(session); const group=lessons.get(key) || []; group.push(session); lessons.set(key,group); }
    const lessonRows = [...lessons.entries()].map(([key, attempts]) => ({key, attempts, latest:[...attempts].sort((a,b) => (b.lastActivityAt || 0) - (a.lastActivityAt || 0))[0]}));
    const final = lessonRows.map(row => row.latest).filter(session => session.scoreFinal && (session.availablePoints ?? 0) > 0);
    return {key, name:records[0].learnerName || records[0].learnerEmail || 'Learner', email:records[0].learnerEmail || '',
      lessons:lessonRows, completed:lessonRows.filter(row => lessonComplete(row.latest)).length,
      latest:Math.max(...records.map(record => record.lastActivityAt || 0)), active:records.reduce((sum,record) => sum + record.timeSpentSeconds,0),
      finalAverage:final.length ? Math.round(final.reduce((sum,record) => sum + (record.score || 0),0) / final.length) : null,
      needsAttention:lessonRows.some(row => row.latest.status === 'Needs Review' || row.latest.checkpointProgress?.some(item => item.graded && item.completed && item.correct === false)),
    };
  }).sort((a,b) => b.latest - a.latest);
}
export function eventsForSessions(events:InteractionEvent[], sessions:LearnerSession[]) {
  const ids = new Set(sessions.map(session => session.sessionId));
  return events.filter(event => event.sessionId ? ids.has(event.sessionId) : sessions.some(session =>
    (event.projectId ? event.projectId === session.projectId : event.deploymentId === session.deploymentId) &&
    (event.learnerId ? event.learnerId === session.learnerId : Boolean(event.learnerEmail) && event.learnerEmail?.toLowerCase() === session.learnerEmail?.toLowerCase())));
}
