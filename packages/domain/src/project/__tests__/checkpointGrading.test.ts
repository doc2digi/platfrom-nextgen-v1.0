import { expect, test } from 'vitest';
import { checkpointGrading, DEFAULT_GRADED_TYPES } from '../checkpointGrading';

test('each automatically graded question type defaults to one point', () => {
  for (const type of DEFAULT_GRADED_TYPES) expect(checkpointGrading({type})).toEqual({graded:true, points:1});
});

test('author settings override defaults', () => {
  expect(checkpointGrading({type:'multiple-choice', points:5})).toEqual({graded:true, points:5});
  expect(checkpointGrading({type:'multiple-choice', contributesToScore:false, points:5})).toEqual({graded:false, points:0});
});

test('practice and informational checkpoints default to zero points', () => {
  for (const type of ['popup-text', 'sticky-note', 'hotspot', 'prediction-pause', 'code', 'concept-check'] as const) {
    expect(checkpointGrading({type})).toEqual({graded:false, points:0});
  }
  expect(checkpointGrading({type:'multiple-choice', contributesToScore:true, points:5, adaptivePractice:{enabled:true, questions:[]}})).toEqual({graded:false, points:0});
});
