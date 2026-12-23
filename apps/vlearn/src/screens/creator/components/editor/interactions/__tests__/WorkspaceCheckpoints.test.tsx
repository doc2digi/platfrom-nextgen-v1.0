import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { InteractionRenderer } from '../InteractionRenderer';
import { createCodingWorkspace } from '../../../../../../../../../packages/domain/src/coding/types';
vi.mock('../../../../../../../../academy/src/coding/CodingWorkspace', () => ({ CodingWorkspace: ({ value, onChange }: any) => <button onClick={() => onChange({ ...value, files: { ...value.files, javascript: 'console.log(42)' } })}>Edit code</button> }));
const base = { id:'practice',timestamp:20,title:'Practice here',pauseVideo:true,x:50,y:50 };

test('fill-blank hides legacy bracketed answers and accepts alternatives', () => {
  const complete = vi.fn();
  render(<InteractionRenderer mode="learner" interaction={{ ...base, type:'fill-blank', templateText:'Learn [HTML].', correctAnswers:['HTML','HyperText Markup Language'] }} onComplete={complete} />);
  expect(screen.getByText('Learn [_____].')).toBeVisible();
  expect(screen.queryByText('Learn [HTML].')).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('textbox', { name:'Your answer' }), { target:{ value:'HyperText Markup Language' } });
  fireEvent.click(screen.getByRole('button', { name:'Check answer' }));
  fireEvent.click(screen.getByRole('button', { name:'Continue' }));
  expect(complete).toHaveBeenCalledWith(true, expect.objectContaining({ textAnswer:'HyperText Markup Language' }));
});

test('spot the mistake allows selecting all correct regions', () => {
  const complete = vi.fn();
  render(<InteractionRenderer mode="learner" interaction={{ ...base, type:'spot-the-mistake', instruction:'Find both mistakes', hotspots:[{ id:'a',x:10,y:10,correct:true,feedback:'First mistake' },{ id:'b',x:20,y:20,correct:true,feedback:'Second mistake' },{ id:'c',x:30,y:30,correct:false,feedback:'Safe area' }] }} onComplete={complete} />);
  fireEvent.click(screen.getByRole('button', { name:/First mistake/ }));
  fireEvent.click(screen.getByRole('button', { name:/Second mistake/ }));
  fireEvent.click(screen.getByRole('button', { name:'Check selection' }));
  fireEvent.click(screen.getByRole('button', { name:'Continue' }));
  expect(complete).toHaveBeenCalledWith(true, expect.anything());
});
test('coding checkpoint preserves legacy snippets and submits edited files', async () => {
  const complete = vi.fn();
  render(<InteractionRenderer mode="learner" interaction={{ ...base,type:'code',codeLanguage:'javascript',codeSnippet:'console.log(1)' }} onComplete={complete} />);
  fireEvent.click(await screen.findByText('Edit code'));
  fireEvent.click(screen.getByRole('button', { name: 'Submit practice & continue' }));
  expect(complete.mock.calls[0][0]).toBeUndefined();
  expect(complete.mock.calls[0][1].workspace.files.javascript).toBe('console.log(42)');
});


test('learner sees default grading and points before answering', () => {
  render(<InteractionRenderer mode="learner" interaction={{...base, type:'true-false', question:'Is this correct?', isTrue:true}} />);
  expect(screen.getByLabelText('Checkpoint grading')).toHaveTextContent('Graded / 1 point');
});

test('learner sees author-assigned points', () => {
  render(<InteractionRenderer mode="learner" interaction={{...base, type:'true-false', question:'Is this correct?', isTrue:true, points:4}} />);
  expect(screen.getByLabelText('Checkpoint grading')).toHaveTextContent('Graded / 4 points');
});

test('learner sees an explicitly ungraded question does not affect score', () => {
  render(<InteractionRenderer mode="learner" interaction={{...base, type:'true-false', question:'Is this correct?', isTrue:true, contributesToScore:false, points:4}} />);
  expect(screen.getByLabelText('Checkpoint grading')).toHaveTextContent('Practice / Does not affect your score');
});
