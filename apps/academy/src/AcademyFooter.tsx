import './academy-footer.css';

export function AcademyFooter({ compact = false }: { compact?: boolean }) {
  if (compact) return <footer className="academy-portal-footer academy-portal-footer--compact">
    <span>© {new Date().getUTCFullYear()} CogverseAI</span>
    <nav aria-label="Academy footer">
      <a href="mailto:contact@cogverseai.com">Help</a>
      <a href="https://cogverseai.com/privacy-policy/">Privacy</a>
      <a href="https://cogverseai.com/terms-of-service/">Terms</a>
    </nav>
  </footer>;
  return <footer className="academy-portal-footer">
    <div className="academy-portal-footer__main">
      <div className="academy-portal-footer__brand">
        <a className="academy-portal-footer__logo" href="/" aria-label="CogverseAI Academy home">
          <span className="academy-portal-footer__mark" aria-hidden="true"><span /></span>
          <span>cogverse<span className="academy-portal-footer__ai">AI</span><small>ACADEMY</small></span>
        </a>
        <p>Learn by exploring. Build by doing. Build AI literacy, strengthen your Python foundations, and turn curiosity into practical skills.</p>
        <a className="academy-portal-footer__parent" href="https://cogverseai.com/about/">An initiative of CogverseAI</a>
      </div>
      <nav className="academy-portal-footer__links" aria-label="Academy footer">
        <div>
          <h2>Explore learning</h2>
          <a href="/app/courses">Browse courses</a>
          <a href="/app/python-lab">Python Lab</a>
        </div>
        <div>
          <h2>Practice &amp; create</h2>
          <a href="/app/studio">Academy Studio</a>
        </div>
        <div>
          <h2>Get in touch</h2>
          <a href="mailto:contact@cogverseai.com">contact@cogverseai.com</a>
          <span>Kolkata, West Bengal, India</span>
        </div>
      </nav>
    </div>
    <div className="academy-portal-footer__bottom">
      <span>© {new Date().getUTCFullYear()} CogverseAI Tech Private Limited. All rights reserved.</span>
      <span>Learn. Practice. Create.</span>
    </div>
  </footer>;
}
