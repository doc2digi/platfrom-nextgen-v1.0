let player: Promise<unknown> | undefined;

// Start fetching the route code while authorization/session creation is in flight.
export function preloadLessonPlayer() {
  if (!player) player = import('../../../../apps/vlearn/src/screens/public/PublishedEmbedScreen').catch(() => { player = undefined; });
  return player;
}
