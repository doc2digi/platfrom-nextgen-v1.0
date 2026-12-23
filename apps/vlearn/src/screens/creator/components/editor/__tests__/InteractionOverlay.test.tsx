import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import type { PopupTextInteraction } from '../../../../../../../../packages/domain/src/project/types';
import { InteractionOverlay } from '../InteractionOverlay';

const interaction: PopupTextInteraction = {
  id: 'interaction-1',
  type: 'popup-text',
  timestamp: 12,
  pauseVideo: true,
  x: 50,
  y: 50,
  title: 'Key idea',
  body: 'Remember this concept.',
};

test('closing an editor interaction does not select it again through click bubbling', () => {
  const onClose = vi.fn();
  const onSelect = vi.fn();
  render(<InteractionOverlay interaction={interaction} mode="editor" onClose={onClose} onSelect={onSelect} />);

  fireEvent.click(screen.getByRole('button', { name: 'Close interaction' }));

  expect(onClose).toHaveBeenCalledOnce();
  expect(onSelect).not.toHaveBeenCalled();
});


test.each([true, false])('paused checkpoints focus and scroll to the question (inline=%s)', async mobileInline => {
  const view = render(<InteractionOverlay interaction={interaction} mode="learner" mobileInline={mobileInline} />);
  const question = screen.getByRole('heading', { name: 'Key idea' });
  const scrollIntoView = vi.fn();
  question.scrollIntoView = scrollIntoView;
  await waitFor(() => expect(question).toHaveFocus());
  expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start', inline: 'nearest', behavior: 'smooth' });
  const answer = screen.getByRole('button', { name: 'Got it' });
  answer.focus();
  view.rerender(<InteractionOverlay interaction={interaction} mode="learner" mobileInline={mobileInline} />);
  expect(answer).toHaveFocus();
  expect(scrollIntoView).toHaveBeenCalledOnce();
});

test('non-pausing interactions do not move focus away from the learner', async () => {
  const view = render(<><button>Keep watching</button><InteractionOverlay interaction={{ ...interaction, pauseVideo: false }} mode="learner" mobileInline /></>);
  const button = screen.getByRole('button', { name: 'Keep watching' });
  button.focus();
  await new Promise<void>(resolve => window.requestAnimationFrame(() => resolve()));
  expect(button).toHaveFocus();
  view.unmount();
});
