import { render, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { LearnerInteractionPanel } from './LearnerInteractionPanel';

test('places one checkpoint in the sidebar and brings it back into fullscreen', () => {
  const sidebar = document.createElement('aside');
  document.body.appendChild(sidebar);
  const view = render(<LearnerInteractionPanel target={sidebar} fullscreen={false}><button>Answer checkpoint</button></LearnerInteractionPanel>);
  expect(within(sidebar).getByRole('button')).toBeVisible();
  expect(view.container.querySelector('button')).toBeNull();
  view.rerender(<LearnerInteractionPanel target={sidebar} fullscreen><button>Answer checkpoint</button></LearnerInteractionPanel>);
  expect(sidebar.querySelector('button')).toBeNull();
  expect(within(view.container).getByRole('button')).toBeVisible();
  expect(document.querySelectorAll('button')).toHaveLength(1);
  sidebar.remove();
});
