export function VideoPlayerShell({ label = 'Video session' }: { label?: string }) {
  return (
    <div className="video-shell" aria-label={label}>
      <div className="stack" style={{ width: '100%' }}>
        <div className="row row--between">
          <span className="chip">Now Playing</span>
          <span className="muted">03:41 / 12:00</span>
        </div>
        <div className="timeline" aria-hidden="true">
          <span />
        </div>
      </div>
    </div>
  );
}
