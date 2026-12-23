// @vitest-environment node
// @vitest-environment node
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import type { PublishedVideoManifest } from '../../../../domain/src/publishing';
import { buildScorm12LaunchHtml } from '../buildScormLaunchHtml';
import { formatScorm12StudentResponse } from '../scormMapping';
import { formatScorm12TimeSpan } from '../scormTime';

const manifest = {
  project: { id: 'lesson', title: 'LMS lesson' }, publishedAt: 1,
  completion: { requirePassingScore: true },
  interactions: [{ id: 'quiz', type: 'multiple-choice', payload: { type: 'multiple-choice', options: [{ id: 'first-option-id' }, { id: 'second-option-id' }, { id: 'third-option-id' }] } }, { id: 'blank', type: 'fill-blank' }, { id: 'boolean', type: 'true-false' }],
} as PublishedVideoManifest;
function launch(initial: Record<string, string> = {}) {
  const values: Record<string, string> = { 'cmi.interactions._count': '0', ...initial };
  const api = {
    LMSInitialize: vi.fn(() => 'true'), LMSGetValue: vi.fn((key: string) => values[key] || ''),
    LMSSetValue: vi.fn((key: string, value: string) => { values[key] = value; if (/cmi.interactions.\d+.id/.test(key)) values['cmi.interactions._count'] = String(Number(values['cmi.interactions._count']) + 1); return 'true'; }),
    LMSCommit: vi.fn(() => 'true'), LMSFinish: vi.fn(() => 'true'),
  };
  const events = new Map<string, (event: any) => void>();
  const documentEvents = new Map<string, () => void>();
  const status = { textContent: '', style: { display: '' } };
  const iframe = { src: '', contentWindow: { postMessage: vi.fn() } };
  const timers: Array<() => void> = [];
  const win: any = { API: api, location: { origin: 'https://lms.example.edu' }, addEventListener: (name: string, callback: any) => events.set(name, callback) };
  win.parent = win;
  const document = { visibilityState: 'visible', getElementById: (id: string) => id === 'player' ? iframe : status, addEventListener: (name: string, callback: any) => documentEvents.set(name, callback) };
  const html = buildScorm12LaunchHtml({ manifest, channelId: 'channel', embedOrigin: 'https://studio.example.com', embedUrl: 'https://studio.example.com/embed/lesson#scorm=capability' });
  runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)![1], { window: win, document, URL, Date, setInterval: (callback: () => void) => { timers.push(callback); return 1; }, clearInterval: vi.fn() });
  const message = (type: string, payload: unknown, origin = 'https://studio.example.com', source = iframe.contentWindow) => events.get('message')!({ origin, source, data: { source: 'cogverse-interactive-video', protocolVersion: '1.0.0', channelId: 'channel', type: `cogverse.embed.${type}`, payload } });
  return { values, api, message, events, iframe, timers, document, documentEvents, status };
}

describe('generated SCORM launch tracking', () => {
  it('carries rounded fractional seconds into the next minute and hour', () => {
    expect(formatScorm12TimeSpan(59.999)).toBe('0000:01:00.00');
    expect(formatScorm12TimeSpan(3599.999)).toBe('0001:00:00.00');
  });
  it('preserves a saved rewind to zero in the generated launch page', () => {
    const runtime = launch({ 'cmi.core.lesson_location': '30', 'cmi.suspend_data': JSON.stringify({ version: 1, currentTime: 0, furthestWatchedTime: 60, attempts: {} }) });
    runtime.message('ready', {});
    expect(runtime.iframe.contentWindow.postMessage.mock.calls[0][0].payload.evidence.currentTime).toBe(0);
  });
  it('keeps the package capability and configures the authenticated message channel', () => {
    const runtime = launch();
    const url = new URL(runtime.iframe.src);
    expect(url.hash).toBe('#scorm=capability');
    expect(url.searchParams.get('channelId')).toBe('channel');
    expect(url.searchParams.get('parentOrigin')).toBe('https://lms.example.edu');
    expect(runtime.values['cmi.core.lesson_status']).toBe('incomplete');
  });
  it('restores LMS bookmark and interaction evidence', () => {
    const runtime = launch({ 'cmi.core.lesson_location': '23', 'cmi.suspend_data': JSON.stringify({ version: 1, currentTime: 20, furthestWatchedTime: 30, attempts: { quiz: { attempts: 1, completed: true, correct: true, score: 1 } } }) });
    runtime.message('ready', {});
    expect(runtime.iframe.contentWindow.postMessage).toHaveBeenCalledWith(expect.objectContaining({ payload: { evidence: expect.objectContaining({ currentTime: 20, furthestWatchedTime: 30, interactionAttempts: expect.objectContaining({ quiz: expect.objectContaining({ completed: true, score: 1 }) }) }) } }), 'https://studio.example.com');
  });
  it('ignores messages from another frame or origin', () => {
    const runtime = launch();
    runtime.message('progress', { currentTime: 100 }, 'https://evil.example');
    runtime.message('progress', { currentTime: 100 }, undefined, {} as any);
    expect(runtime.values['cmi.core.lesson_location']).toBeUndefined();
  });
  it('records actual answers, ignores duplicate delivery and records retries', () => {
    const runtime = launch();
    runtime.message('ready', {});
    const attempt = { interactionId: 'quiz', attempts: 1, completed: true, correct: false, response: { selectedOptionIds: ['first-option-id', 'second-option-id'] } };
    runtime.message('interaction', { attempt });
    runtime.message('interaction', { attempt });
    runtime.message('interaction', { attempt: { ...attempt, attempts: 2, correct: true, response: { selectedOptionIds: ['third-option-id'] } } });
    runtime.message('interaction', { attempt: { interactionId: 'boolean', attempts: 1, completed: true, correct: false, response: { booleanAnswer: true } } });
    expect(runtime.values['cmi.interactions._count']).toBe('3');
    expect(runtime.values['cmi.interactions.0.student_response']).toBe('a,b');
    expect(runtime.values['cmi.interactions.0.result']).toBe('wrong');
    expect(runtime.values['cmi.interactions.1.student_response']).toBe('c');
    expect(runtime.values['cmi.interactions.2.student_response']).toBe('true');
  });
  it('reports scores, commits while paused and finishes once', () => {
    const runtime = launch();
    runtime.message('state', { evidence: { currentTime: 50, furthestWatchedTime: 60, interactionAttempts: {} }, evaluation: { completed: true, successStatus: 'passed', score: { percent: 80 } } });
    expect(runtime.values['cmi.core.score.raw']).toBe('80');
    expect(runtime.values['cmi.core.lesson_status']).toBe('passed');
    runtime.timers[0]();
    expect(runtime.api.LMSCommit.mock.calls.length).toBeGreaterThan(1);
    runtime.events.get('pagehide')!({ persisted: false });
    runtime.events.get('beforeunload')!({});
    expect(runtime.api.LMSFinish).toHaveBeenCalledTimes(1);
    expect(runtime.values['cmi.core.session_time']).toMatch(/^\d{4}:\d{2}:\d{2}\.\d{2}$/);
  });
  it('surfaces LMS save failures', () => {
    const runtime = launch();
    runtime.api.LMSCommit.mockReturnValue('false');
    runtime.timers[0]();
    expect(runtime.status.textContent).toContain('could not save progress');
  });
  it('formats structured response evidence for the reusable SCORM adapter', () => {
    expect(formatScorm12StudentResponse(manifest.interactions[0], { response: { selectedOptionIds: ['third-option-id', 'first-option-id'] } } as any)).toBe('c,a');
    expect(formatScorm12StudentResponse({ type: 'multiple-choice' } as any, { response: { selectedOptionIds: ['a', 'b'] } } as any)).toBe('a,b');
    expect(formatScorm12StudentResponse({ type: 'fill-blank' } as any, { response: { textAnswer: 'hello' } } as any)).toBe('hello');
    expect(formatScorm12StudentResponse({ type: 'true-false' } as any, { correct: false, response: { booleanAnswer: true } } as any)).toBe('true');
    expect(formatScorm12StudentResponse({ type: 'true-false' } as any, { correct: true } as any)).toBe('');
  });
});
