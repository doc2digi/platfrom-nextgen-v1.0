import { expect, test } from 'vitest';
import { eventsForSessions, learnerGroups, type LearnerSession } from './learnerAnalytics';
const base:LearnerSession={sessionId:'a',deploymentId:'copy-a',projectId:'source',learnerId:'learner',learnerName:'Asha',learnerEmail:'asha@example.com',status:'Completed',score:80,scoreFinal:true,availablePoints:5,timeSpentSeconds:60,lastActivityAt:1};
test('counts unique source lessons and uses the latest attempt for progress and scores', () => {
  const groups=learnerGroups([base,{...base,sessionId:'b',deploymentId:'copy-b',score:90,lastActivityAt:2},{...base,sessionId:'c',projectId:'ungraded',availablePoints:0,score:0}]);
  expect(groups).toHaveLength(1);
  expect(groups[0]).toMatchObject({completed:2,active:180,finalAverage:90});
  expect(groups[0].lessons).toHaveLength(2);
});
test('unfinished scores and ungraded lessons do not lower the final average', () => {
  const groups=learnerGroups([{...base,scoreFinal:false},{...base,sessionId:'b',projectId:'practice',availablePoints:0,score:0}]);
  expect(groups[0].finalAverage).toBeNull();
});
test('learner event matching isolates session, project and learner identity', () => {
  const events=[
    {id:'own',event:'completed',interactionId:'q',learnerId:'learner',projectId:'source'},
    {id:'other',event:'completed',interactionId:'q',learnerId:'another',projectId:'source'},
    {id:'elsewhere',event:'completed',interactionId:'q',learnerId:'learner',projectId:'different'},
    {id:'session',event:'completed',interactionId:'q',sessionId:'a'},
  ];
  expect(eventsForSessions(events,[base]).map(item => item.id)).toEqual(['own','session']);
});
