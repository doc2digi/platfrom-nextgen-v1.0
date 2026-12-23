import { useEffect, useState, type FormEvent } from 'react';
import { ProgramMarkdown } from './ProgramCatalog';
import { linkedinShareUrl, type PortfolioDraft } from './portfolioPolicy';

type PortfolioState = { draft: PortfolioDraft | null; slug: string | null; publishedAt: number | null };
type Request = (action: string, data?: Record<string, unknown>) => Promise<any>;
const emptyDraft: PortfolioDraft = {
  title: '', author: '', role: '', challenge: '', contribution: '', reflection: '', demo: '', repository: '',
};
const sections = [
  ['challenge', 'The challenge', 3000],
  ['contribution', 'My contribution', 6000],
  ['reflection', 'What changed and what I learned', 4000],
] as const;

function CaseStudy({ draft }: { draft: PortfolioDraft }) {
  return <div className="portfolio-case">
    <div className="project-banner">
      <p className="eyebrow">ENGINEERING CASE STUDY</p>
      <h2>{draft.title || 'Untitled project'}</h2>
      <p>{[draft.author, draft.role].filter(Boolean).join(' · ')}</p>
    </div>
    {sections.map(([key, label]) => draft[key].trim() && <section className="surface" key={key}>
      <h3>{label}</h3><ProgramMarkdown>{draft[key]}</ProgramMarkdown>
    </section>)}
    {(draft.demo || draft.repository) && <div className="surface action-row">
      {draft.demo && <a href={draft.demo} target="_blank" rel="noopener noreferrer">View demo or evidence ↗</a>}
      {draft.repository && <a href={draft.repository} target="_blank" rel="noopener noreferrer">View repository ↗</a>}
    </div>}
  </div>;
}

export function PortfolioEditor({ request, approvedEvidence }: {
  request: Request;
  approvedEvidence: { title: string; url: string }[];
}) {
  const [record, setRecord] = useState<PortfolioState>();
  const [draft, setDraft] = useState(emptyDraft);
  const [preview, setPreview] = useState(false);
  const [confirmPublic, setConfirmPublic] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const load = async () => {
    setError('');
    try {
      const value = await request('portfolio');
      setRecord(value);
      setDraft({ ...emptyDraft, ...value.draft });
    } catch (reason) { setError((reason as Error).message); }
  };
  useEffect(() => { void load(); }, []);

  function change(key: keyof PortfolioDraft, value: string) {
    setDraft(current => ({ ...current, [key]: value }));
    setConfirmPublic(false);
    setMessage('');
  }

  async function save(action: 'savePortfolio' | 'publishPortfolio' | 'unpublishPortfolio') {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (action === 'publishPortfolio' && [draft.title, draft.author, draft.challenge, draft.contribution].some(value => !value.trim())) {
        setPreview(false);
        throw new Error('Add a project title, display name, challenge, and contribution before publishing.');
      }
      const published = await request(action, action === 'unpublishPortfolio' ? {} : { ...draft, confirmPublic });
      setRecord({ ...published, draft });
      setConfirmPublic(false);
      setMessage(action === 'publishPortfolio' ? 'Portfolio published. Your share link is ready.'
        : action === 'unpublishPortfolio' ? 'Portfolio unpublished. Your draft is still available.'
        : 'Private draft saved.');
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  const validUrl = (value: string) => {
    if (!value.trim()) return '';
    try { return new URL(value).protocol === 'https:' ? value : ''; }
    catch { return ''; }
  };
  const publicUrl = record?.publishedAt && record.slug ? new URL('/portfolio/' + record.slug, location.origin).href : '';
  if (!record) return <div className="surface">{error ? <p role="alert">{error} <button onClick={load}>Retry</button></p> : <p role="status">Loading your portfolio…</p>}</div>;

  return <div className="surface portfolio-editor">
    <h2>Engineering portfolio</h2>
    <p>Turn your project into a case study you can share. Your draft is private until you publish it.</p>
    {publicUrl && <div className="portfolio-sharing">
      <h3>Your published portfolio</h3>
      <label>Public link<input readOnly value={publicUrl} onFocus={event => event.currentTarget.select()} /></label>
      <div className="action-row">
        <a href={publicUrl} target="_blank" rel="noopener noreferrer">Open public page ↗</a>
        <a className="cta" href={linkedinShareUrl(publicUrl)} target="_blank" rel="noopener noreferrer">Share on LinkedIn ↗</a>
        <button className="outline" type="button" disabled={busy} onClick={() => void save('unpublishPortfolio')}>Unpublish</button>
      </div>
      <p className="muted">Saving a draft keeps the current public version. Publish again to share your edits.</p>
    </div>}
    <div className="action-row" role="group" aria-label="Portfolio view">
      <button type="button" aria-pressed={!preview} onClick={() => setPreview(false)}>Edit draft</button>
      <button className="outline" type="button" aria-pressed={preview} onClick={() => setPreview(true)}>Preview</button>
    </div>
    {preview && <CaseStudy draft={{ ...draft, demo: validUrl(draft.demo), repository: validUrl(draft.repository) }} />}
    <form onSubmit={(event: FormEvent) => { event.preventDefault(); if (confirmPublic && !busy) void save('publishPortfolio'); }}>
      <fieldset hidden={preview} disabled={busy || preview} className="portfolio-fields">
        <label>Project title<input value={draft.title} maxLength={150} required onChange={event => change('title', event.target.value)} /></label>
        <label>Name to display publicly<input value={draft.author} maxLength={100} required onChange={event => change('author', event.target.value)} /></label>
        <label>Your role (optional)<input value={draft.role} maxLength={120} onChange={event => change('role', event.target.value)} /></label>
        {sections.map(([key, label, max]) => <label key={key}>{label}
          <textarea value={draft[key]} maxLength={max} required={key !== 'reflection'} onChange={event => change(key, event.target.value)} />
        </label>)}
        <p className="muted">Use Markdown in the case study. Summarize feedback in your own words and include materials you have permission to share.</p>
        {approvedEvidence.length > 0 && <label>Choose an approved submission as a starting point
          <select value="" onChange={event => { if (event.target.value) change('demo', event.target.value); }}>
            <option value="">Choose approved evidence (optional)</option>
            {approvedEvidence.map((item, index) => <option key={index} value={item.url}>{item.title}</option>)}
          </select>
        </label>}
        <label>Demo or evidence URL (optional)<input type="url" value={draft.demo} onChange={event => change('demo', event.target.value)} /></label>
        <label>Repository URL (optional)<input type="url" value={draft.repository} onChange={event => change('repository', event.target.value)} /></label>
      </fieldset>
      {preview && <label className="portfolio-consent"><input type="checkbox" checked={confirmPublic} disabled={busy}
        onChange={event => setConfirmPublic(event.target.checked)} /> I have permission to share these materials and want this page to be public.</label>}
      <div className="action-row">
        <button className="outline" type="button" disabled={busy} onClick={() => void save('savePortfolio')}>Save private draft</button>
        {preview && <button type="submit" disabled={!confirmPublic || busy}>{publicUrl ? 'Publish changes' : 'Publish portfolio'}</button>}
      </div>
    </form>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert" className="error">{error}</p>}
  </div>;
}

export function PublicPortfolio({ slug }: { slug: string }) {
  const [draft, setDraft] = useState<PortfolioDraft>();
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/training?portfolio=' + encodeURIComponent(slug), { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error(response.status === 404 ? 'This portfolio is unavailable.' : 'The portfolio could not load.');
        const result = await response.json();
        setDraft(result.portfolio);
        document.title = result.portfolio.title + ' | CogverseAI Industry Lab';
      }).catch(reason => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [slug]);
  return <main className="public-portfolio">
    <a href="/">CogverseAI Industry Lab</a>
    <h1>Engineering portfolio</h1>
    {error ? <p role="alert">{error}</p> : draft ? <>
      <CaseStudy draft={draft} />
      <div className="action-row portfolio-public-actions">
        <a className="cta" href={linkedinShareUrl(location.href)} target="_blank" rel="noopener noreferrer">Share on LinkedIn ↗</a>
        <a href="/#programs">Explore Industry Lab programs →</a>
      </div>
    </> : <p role="status">Loading portfolio…</p>}
  </main>;
}
