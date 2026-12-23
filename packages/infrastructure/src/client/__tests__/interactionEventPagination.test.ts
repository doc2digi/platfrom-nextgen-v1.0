import { afterEach, expect, test, vi } from 'vitest';
vi.mock('../firebase', () => ({auth:{currentUser:{getIdToken:async () => 'token'}}, DEFAULT_INITIAL_CREDITS:0}));
import { fetchCreatorInteractionEvents, fetchCreatorLearnerSessions } from '../rbacService';
afterEach(() => vi.unstubAllGlobals());

test('platform requests follow every event page and retain lesson filters and authentication', async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce({ok:true, json:async () => ({events:[{id:'first'}], nextCursor:'cursor-500'})})
    .mockResolvedValueOnce({ok:true, json:async () => ({events:[{id:'last'}], nextCursor:null})});
  vi.stubGlobal('fetch', fetcher);
  expect(await fetchCreatorInteractionEvents(undefined, 'lesson', true)).toEqual({events:[{id:'first'}, {id:'last'}]});
  expect(fetcher).toHaveBeenCalledTimes(2);
  const query = new URL(fetcher.mock.calls[1][0], 'https://example.com').searchParams;
  expect(query.get('deploymentId')).toBe('lesson');
  expect(query.get('cursor')).toBe('cursor-500');
  expect(query.get('paged')).toBe('true');
  expect(fetcher.mock.calls[1][1].headers.Authorization).toBe('Bearer token');
});

test('a failed remaining page is reported instead of displaying partial analytics', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce({ok:true, json:async () => ({events:[], nextCursor:'next'})})
    .mockResolvedValueOnce({ok:false, status:500}));
  await expect(fetchCreatorInteractionEvents(undefined, undefined, true)).rejects.toThrow('Unable to load interaction events');
});

test('legacy callers still request one page', async () => {
  const fetcher = vi.fn().mockResolvedValue({ok:true, json:async () => ({events:[]})});
  vi.stubGlobal('fetch', fetcher);
  expect(await fetchCreatorInteractionEvents()).toEqual({events:[]});
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0][0]).not.toContain('paged');
});


test('lesson reports load all learner session pages', async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce({ok:true, json:async () => ({sessions:[{sessionId:'one'}], nextCursor:'next'})})
    .mockResolvedValueOnce({ok:true, json:async () => ({sessions:[{sessionId:'two'}], nextCursor:null})});
  vi.stubGlobal('fetch', fetcher);
  expect(await fetchCreatorLearnerSessions('project',true,true)).toEqual({sessions:[{sessionId:'one'},{sessionId:'two'}]});
  const query = new URL(fetcher.mock.calls[1][0], 'https://example.com').searchParams;
  expect(query.get('projectId')).toBe('project');
  expect(query.get('cursor')).toBe('next');
});
