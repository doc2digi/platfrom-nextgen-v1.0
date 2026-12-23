import { useEffect, useRef } from 'react';
import { createEmbedHostBridge } from '../../../video/src/embed/hostBridge';
import { numberIn, record, type RuntimeRegistry } from './registry';
import type { RuntimeView } from './RuntimeHost';
import type { RuntimeCommand } from '../../../../contracts/learningRuntime';

function videoUrl(content: unknown, origins: ReadonlySet<string>) {
  if (!record(content) || typeof content.url !== 'string' || !content.url) {
    throw Error('Configure a VLearn playback URL for this fixture.');
  }
  const url = new URL(content.url);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!origins.has(url.origin) || url.username || url.password ||
      !(url.protocol === 'https:' || (loopback && url.protocol === 'http:')) ||
      !/^\/(embed|demo)\/[\w-]+\/?$/.test(url.pathname)) {
    throw Error('Expected a VLearn playback URL from a configured origin.');
  }
  return url;
}

export function registerVideo(registry: RuntimeRegistry<RuntimeView>, origins: ReadonlySet<string>) {
  return registry.register({
    id: 'vlearn-embed', kind: 'video', version: '1', capabilities: ['play', 'pause', 'seek', 'restore'],
    validate: asset => { videoUrl(asset.content, origins); },
    create(asset, notify) {
      const url = videoUrl(asset.content, origins);
      const iframe = document.createElement('iframe');
      iframe.title = asset.title;
      iframe.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture';
      iframe.allowFullscreen = true;
      iframe.style.cssText = 'width:100%;height:clamp(420px,70vh,850px);border:0;display:block';
      const channelId = crypto.randomUUID();
      url.searchParams.set('channelId', channelId);
      url.searchParams.set('parentOrigin', window.location.origin);
      let bridge: ReturnType<typeof createEmbedHostBridge> | undefined;
      let position = 0, lastReported = 0, completed = false;
      let endStartup: (reason?: Error) => void = () => {};
      const driver = {
        start: () => new Promise<void>((resolve, reject) => {
          const timer = window.setTimeout(() => endStartup(Error('VLearn did not report ready. Check publication and viewer access.')), 20000);
          endStartup = reason => {
            window.clearTimeout(timer);
            if (reason) reject(reason); else resolve();
          };
          bridge = createEmbedHostBridge({
            iframe, channelId, embedOrigin: url.origin,
            onReady: () => endStartup(),
            onProgress: ({ currentTime }) => {
              if (!numberIn(currentTime, 0, Number.MAX_SAFE_INTEGER)) return;
              position = currentTime;
              if (Math.abs(position - lastReported) >= .25) {
                lastReported = position;
                notify({ type:'position-changed', seconds:position });
              } else notify();
            },
            onInteraction: attempt => notify({ type:'answer-submitted', response:attempt.interactionId }),
            onCompleted: () => {
              if (completed) return;
              completed = true;
              notify({ type:'activity-completed' });
            },
            onError: (_code, message) => {
              endStartup(Error(message));
              notify({ type:'runtime-error', message });
            },
          });
          iframe.src = url.href;
        }),
        state: () => ({ position, completed }),
        restore(snapshot: unknown) {
          if (!record(snapshot) || !numberIn(snapshot.position, 0, Number.MAX_SAFE_INTEGER)) throw Error('Invalid video position.');
          // The player owns watched time, attempts and completion evidence.
          bridge?.seek(snapshot.position);
        },
        command(command: RuntimeCommand) {
          if (command.type === 'play') { bridge?.play(); notify({ type:'playback-started' }); }
          if (command.type === 'pause') { bridge?.pause(); notify({ type:'playback-paused' }); }
          if (command.type === 'seek') {
            if (!numberIn(command.seconds, 0, Number.MAX_SAFE_INTEGER)) throw Error('Invalid video position.');
            bridge?.seek(command.seconds);
          }
        },
        restrict: () => bridge?.pause(),
        dispose() {
          endStartup(Error('Video runtime disposed.'));
          bridge?.dispose();
          iframe.remove();
          iframe.removeAttribute('src');
        },
      };
      return { driver, view: function VideoView({ runtime }) {
        const host = useRef<HTMLDivElement>(null);
        useEffect(() => {
          host.current?.append(iframe);
          return () => iframe.remove();
        }, []);
        const locked = runtime.mode === 'follow-host' || runtime.mode === 'review';
        return <div ref={host} inert={locked}/>;
      } };
    },
  });
}
