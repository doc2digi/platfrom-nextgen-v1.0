import {test} from 'node:test';import assert from 'node:assert/strict';import {program,open,admin,link,id} from './policy.ts';
const p={title:'AI engineering',kind:'training',audience:'student',fee:4999,seats:20,weeks:8,deadline:'2027-01-31',description:'Real product',outcomes:'Portfolio',status:'published'};
test('sample challenges preserve Markdown and can be omitted or cleared', () => {
  const sampleChallenge = '### Brief\n\n- Build a **prototype**';
  assert.equal(program({ ...p, sampleChallenge }).sampleChallenge, sampleChallenge);
  assert.equal(program({ ...p, sampleChallenge: ' ' }).sampleChallenge, '');
  assert.equal('sampleChallenge' in program(p), false);
  assert.throws(() => program({ ...p, sampleChallenge: 'x'.repeat(6001) }));
});
test('program roadmap accepts Markdown, can be cleared, and is optional for old clients', () => {
  const weeklyRoadmap = '### Week 1\n\n- **Discover** the problem';
  assert.equal(program({ ...p, weeklyRoadmap }).weeklyRoadmap, weeklyRoadmap);
  assert.equal(program({ ...p, weeklyRoadmap: ' ' }).weeklyRoadmap, '');
  assert.equal('weeklyRoadmap' in program(p), false);
  assert.throws(() => program({ ...p, weeklyRoadmap: 'x'.repeat(12001) }));
});
test('paid training accepted; paid internships rejected',()=>{assert.equal(program(p).fee,4999);assert.throws(()=>program({...p,kind:'internship'}));assert.equal(program({...p,kind:'internship',fee:0}).fee,0)});
test('publication and deadline',()=>{assert.equal(open(p,new Date('2027-01-31T12:00:00Z')),true);assert.equal(open(p,new Date('2027-01-31T19:00:00Z')),false);assert.equal(open({...p,status:'draft'}),false)});
test('authorization and validation',()=>{assert.equal(admin('a',false,'b,c'),false);assert.equal(admin('a',false,'a,b'),true);assert.equal(admin('a',true,''),true);assert.throws(()=>link('javascript:alert(1)'));assert.throws(()=>id('../x'));assert.throws(()=>program({...p,seats:-1}));assert.throws(()=>program({...p,deadline:'2027-02-30'}))});

import {trainingRole,profileFields} from './policy.ts';
import {snapshotAttempt,matchesReview} from './submissionAttempts.ts';
import {reminderWindow,updateFields} from './cohortUpdates.ts';
import {linkedinShareUrl,portfolioFields} from './portfolioPolicy.ts';
import {cohortTeamFields,matchesActiveCohort} from './cohortTeams.ts';

test('team assignments require an active enrollment in the selected cohort', () => {
  assert.equal(matchesActiveCohort({cohortId:'cohort-a',status:'active'},'cohort-a'),true);
  assert.equal(matchesActiveCohort({cohortId:'cohort-b',status:'active'},'cohort-a'),false);
  assert.equal(matchesActiveCohort({cohortId:'cohort-a',status:'inactive'},'cohort-a'),false);
  assert.deepEqual(cohortTeamFields({name:' Team A ',repo:'https://github.com/example/team-a',teamId:'ignored'}),{name:'Team A',repo:'https://github.com/example/team-a'});
  assert.throws(()=>cohortTeamFields({name:'Team B',repo:'http://example.com'}));
});

test('portfolios accept private drafts and publish only explicitly selected fields', () => {
  const draft = {title:'',author:'',role:'',challenge:'',contribution:'',reflection:'',demo:'',repository:''};
  assert.deepEqual(portfolioFields({...draft,uid:'private',mentorFeedback:'private'},false),draft);
  assert.throws(()=>portfolioFields(draft,true));
  const study={...draft,title:'Retrieval assistant',author:'Engineer',challenge:'Find lesson moments',contribution:'Built **retrieval**'};
  assert.deepEqual(portfolioFields(study,true),study);
  assert.throws(()=>portfolioFields({...study,demo:'javascript:alert(1)'},true));
  const url='https://training.cogverseai.com/portfolio/example';
  assert.equal(new URL(linkedinShareUrl(url)).searchParams.get('url'),url);
});

test('announcements validate dates and visibility and preserve Markdown', () => {
  const update = { title:'Demo day', body:'Bring your **prototype**.', eventDate:'2027-02-07', archived:false };
  assert.deepEqual(updateFields(update), update);
  assert.equal(updateFields({...update, eventDate:''}).eventDate, '');
  assert.throws(() => updateFields({...update, eventDate:'2027-02-30'}));
  assert.throws(() => updateFields({...update, archived:'false'}));
  assert.equal(reminderWindow('2027-02-07','2027-02-07'), true);
  assert.equal(reminderWindow('2027-02-14','2027-02-07'), true);
  assert.equal(reminderWindow('2027-02-15','2027-02-07'), false);
  assert.equal(reminderWindow('2027-02-06','2027-02-07'), false);
});

test('legacy submissions archive as attempt one and preserve mentor feedback', () => {
  const legacy = { evidence: 'https://example.com/first', notes: 'Initial design', status: 'revision', feedback: 'Add tests', score: 0, reviewedAt: 123 };
  const archived = snapshotAttempt(legacy);
  assert.equal(archived.attempt, 1);
  assert.equal(archived.evidence, legacy.evidence);
  assert.equal(archived.feedback, legacy.feedback);
  assert.equal(archived.score, 0);
  assert.equal(archived.reviewedAt, 123);
});

test('review guard rejects a replaced attempt or an intervening mentor decision', () => {
  assert.equal(matchesReview({}, 1, null), true);
  assert.equal(matchesReview({attempt: 2}, 1, null), false);
  assert.equal(matchesReview({attempt: 2, reviewedAt: 42}, 2, null), false);
  assert.equal(matchesReview({attempt: 2, reviewedAt: 42}, 2, 42), true);
});
import {calendarDate, sprintWeek, sprintDay, weekOn, chooseNextTask, weeklyGoals} from './sprints.ts';

test('sprint weeks follow India calendar dates and retain blank goal lines', () => {
  const today = sprintDay(new Date('2027-01-07T19:00:00Z'));
  assert.equal(today, '2027-01-08');
  assert.equal(weekOn('2027-01-01', today), 2);
  assert.equal(weekOn('2027-01-09', today), null);
  assert.equal(weeklyGoals('\nDesign and test'), '\nDesign and test');
  assert.throws(() => calendarDate('2027-02-30'));
  assert.throws(() => sprintWeek('53'));
  assert.equal(sprintWeek(''), null);
});

test('Next up prioritizes revisions and excludes approved, submitted and future sprint work', () => {
  const tasks = [{id:'future', sprintWeek:3}, {id:'approved'}, {id:'submitted'},
    {id:'today', dueDate:'2027-01-08'}, {id:'revision', sprintWeek:1}];
  const statuses = new Map([['approved','approved'], ['submitted','submitted'], ['revision','revision']]);
  assert.equal(chooseNextTask(tasks, statuses, 2, '2027-01-08')?.id, 'revision');
  statuses.set('revision','approved');
  assert.equal(chooseNextTask(tasks, statuses, 2, '2027-01-08')?.id, 'today');
  assert.equal(chooseNextTask(tasks.slice(0,3), statuses, 2, '2027-01-08'), undefined);
});
test('local roles and explicit bootstrap only',()=>{assert.equal(trainingRole('a','participant','b'),'participant');assert.equal(trainingRole('a','admin',''),'admin');assert.equal(trainingRole('a','participant','a'),'admin');});
test('profile cannot set privileged fields',()=>{assert.deepEqual(profileFields({name:'A',audience:'student',background:'',portfolio:'',role:'admin',accessStatus:'active',uid:'other'}),{name:'A',audience:'student',background:'',portfolio:''});});
