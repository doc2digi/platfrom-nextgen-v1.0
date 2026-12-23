import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ user: {getIdToken:async () => 'signed-in'} }) }));
import { OnDemandAIQAModal } from '../../creator/components/editor/OnDemandAIQAModal';
afterEach(() => vi.unstubAllGlobals());
test('prepared tutor preview never exposes live question entry or sends AI or voice requests', () => {
  const fetcher=vi.fn(); vi.stubGlobal('fetch',fetcher);
  render(<OnDemandAIQAModal preparedPreview isOpen onClose={() => {}} onResumeVideo={() => {}} currentTime={0} videoTitle="Demo" videoDescription="" transcript={[{id:'s',startTime:0,endTime:10,text:'Prepared lesson excerpt'}]} />);
  fireEvent.click(screen.getByText('What happens at 00:00?'));
  expect(screen.getByText('Prepared lesson excerpt')).toBeVisible();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(fetcher).not.toHaveBeenCalled();
});
