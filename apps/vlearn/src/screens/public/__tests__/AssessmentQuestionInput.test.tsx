import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { AssessmentQuestionInput } from '../AssessmentQuestionInput';

test('multi-select changes an array rather than replacing a single choice', () => {
  const onChange = vi.fn();
  render(<AssessmentQuestionInput index={0} question={{ id: 'q', type: 'multi-select', question: 'Select all', options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }] }} value={['a']} onChange={onChange} />);
  fireEvent.click(screen.getByRole('checkbox', { name: 'B' }));
  expect(onChange).toHaveBeenCalledWith(['a', 'b']);
});

test('ordering supports keyboard-accessible movement', () => {
  const onChange = vi.fn();
  render(<AssessmentQuestionInput index={0} question={{ id: 'q', type: 'ordering', question: 'Order', items: [{ id: 'b', text: 'Second' }, { id: 'a', text: 'First' }] }} onChange={onChange} />);
  fireEvent.click(screen.getByRole('button', { name: 'Move step 1 down' }));
  expect(onChange).toHaveBeenCalledWith(['a', 'b']);
});
