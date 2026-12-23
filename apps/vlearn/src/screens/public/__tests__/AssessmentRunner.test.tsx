import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { AssessmentRunner } from '../AssessmentRunner';
import type { AssessmentResponse } from '../AssessmentQuestionInput';

test('one question at a time retains answers and flags through final review', async () => {
  const submit = vi.fn();
  function Harness() {
    const [responses, setResponses] = useState<Record<string, AssessmentResponse>>({});
    return <AssessmentRunner questions={[{ id: 'a', type: 'fill-blank', question: 'First question' }, { id: 'b', type: 'fill-blank', question: 'Second question' }]} responses={responses} onChange={(id, value) => setResponses(current => ({ ...current, [id]: value }))} seconds={120} busy={false} onSubmit={submit} saveStatus="saved" onRetrySave={() => {}} focusLossCount={0} onFocusLoss={() => {}} />;
  }
  render(<Harness />);
  const user = userEvent.setup();
  expect(screen.queryByText('Second question')).not.toBeInTheDocument();
  await user.type(screen.getByRole('textbox'), 'My answer');
  await user.click(screen.getByRole('button', { name: 'Flag question for review' }));
  await user.click(screen.getByRole('button', { name: 'Next question' }));
  expect(screen.queryByText('First question')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Go to question 1, answered, flagged' }));
  expect(screen.getByRole('textbox')).toHaveValue('My answer');
  await user.click(screen.getAllByRole('button', { name: 'Review answers' })[0]);
  expect(screen.getByText(/1 unanswered/)).toBeVisible();
  expect(submit).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Submit assessment' }));
  expect(submit).toHaveBeenCalledOnce();
});
