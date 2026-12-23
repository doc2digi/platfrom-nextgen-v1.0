import { useEffect, useState } from 'react';

export function StartupSplash({ signingIn = false }: { signingIn?: boolean }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    const timer = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(timer);
  }, [signingIn]);
  return <div className="vlearn-splash" role="status" aria-live="polite" aria-busy="true">
    <div className="vlearn-splash__glow" aria-hidden="true" />
    <div className="vlearn-splash__content">
      <div className="vlearn-splash__mark"><img src="/vlearn-logo-icon.svg" alt="" width="72" height="72" /></div>
      <p className="vlearn-splash__eyebrow">LEARNING, MADE INTERACTIVE</p>
      <h1 className="vlearn-splash__name">VLearn<span>Studio</span></h1>
      <p className="vlearn-splash__tagline">Watch. Explore. Understand.</p>
      <div className="vlearn-splash__loader" aria-hidden="true"><span /></div>
      <p className="vlearn-splash__status">{signingIn ? slow ? 'Still signing you in. Checking your account access…' : 'Signing you in… Restoring your saved session.' : 'Loading VLearn Studio...'}</p>
    </div>
    <p className="vlearn-splash__footer">A little curiosity goes a long way.</p>
  </div>;
}
