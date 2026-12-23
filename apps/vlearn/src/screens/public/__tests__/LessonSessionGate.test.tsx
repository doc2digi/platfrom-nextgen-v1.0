import { act, render, screen, waitFor } from '@testing-library/react';
import { StrictMode, useEffect } from 'react';
import userEvent from '@testing-library/user-event';
import { beforeEach, afterEach, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('../../../../../../packages/infrastructure/src/client/firebase', () => ({ auth: { currentUser: { getIdToken: async () => 'token' } } }));
import { LessonSessionGate } from '../LessonSessionGate';
beforeEach(() => { vi.clearAllMocks(); vi.stubGlobal('fetch', mocks.fetch); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const ok = () => ({ ok: true, json: async () => ({ evidence: { currentTime: 30 } }) });
test('blocked tab cannot render player until an explicit takeover', async () => {
  mocks.fetch.mockResolvedValueOnce({ ok: false, status: 409 }).mockImplementation(async () => ok());
  render(<LessonSessionGate sessionId="session">{(_lease, _lost, evidence) => <div>Player at {evidence?.currentTime}</div>}</LessonSessionGate>);
  expect(await screen.findByText('This lesson is already open elsewhere')).toBeVisible();
  expect(screen.queryByText(/Player at/)).not.toBeInTheDocument();
  await userEvent.setup().click(screen.getByRole('button', { name: 'Continue here' }));
  expect(await screen.findByText('Player at 30')).toBeVisible();
  const bodies = mocks.fetch.mock.calls.map(([, options]) => JSON.parse(options.body));
  expect(bodies.map(body => body.action)).toEqual(['acquire', 'takeover']);
  expect(bodies[0].lease).toBe(bodies[1].lease);
});
test('heartbeat rejection unmounts player and releases only its own lease', async () => {
  vi.useFakeTimers();
  mocks.fetch.mockResolvedValueOnce(ok()).mockResolvedValue({ ok: false, status: 409 });
  const cleanup = vi.fn();
  const Player = () => { useEffect(() => cleanup, []); return <div>Active player</div>; };
  const view = render(<LessonSessionGate sessionId="session">{() => <Player />}</LessonSessionGate>);
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  expect(screen.getByText('Active player')).toBeVisible();
  await act(async () => { await vi.advanceTimersByTimeAsync(20000); });
  expect(screen.queryByText('Active player')).not.toBeInTheDocument();
  expect(screen.getByText('This lesson is already open elsewhere')).toBeVisible();
  view.unmount();
  expect(cleanup).toHaveBeenCalledTimes(1);
});
test('closing the active lesson releases its lease', async () => {
  mocks.fetch.mockImplementation(async () => ok());
  const view = render(<LessonSessionGate sessionId="session">{() => <div>Active player</div>}</LessonSessionGate>);
  await screen.findByText('Active player'); view.unmount();
  await waitFor(() => expect(mocks.fetch.mock.calls.map(([, options]) => JSON.parse(options.body).action)).toEqual(['acquire', 'release']));
});

test('StrictMode does not leave a competing lease from its discarded mount', async () => {
  mocks.fetch.mockImplementation(async () => ok());
  render(<StrictMode><LessonSessionGate sessionId="session">{() => <div>Active player</div>}</LessonSessionGate></StrictMode>);
  expect(await screen.findByText('Active player')).toBeVisible();
  expect(mocks.fetch.mock.calls.map(([, options]) => JSON.parse(options.body).action)).toEqual(['acquire']);
});
