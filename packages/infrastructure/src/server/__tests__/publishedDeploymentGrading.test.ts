import { expect, test } from 'vitest';
import { publicDeployment } from '../publishedDeployment';

test('learner grading labels follow authoritative published rules without mutating saved data', () => {
  const record: any = { id:'lesson', ownerUid:'owner', manifest: { interactions:[
    {id:'q1', rule:{graded:true, points:3}}, {id:'retry', rule:{graded:false, points:0}},
  ] }, projectSnapshot: { interactions:[
    {id:'q1', type:'true-false'}, {id:'retry', type:'true-false', contributesToScore:true, points:5},
  ] } };
  const result = publicDeployment(record);
  expect(result.projectSnapshot.interactions).toMatchObject([
    {id:'q1', contributesToScore:true, points:3}, {id:'retry', contributesToScore:false, points:0},
  ]);
  expect(record.projectSnapshot.interactions[1].points).toBe(5);
});
