import { useEffect, useRef, useState, type ReactNode } from 'react';
import Markdown from 'react-markdown';
import { ArrowRight, CalendarDays, Clock, Users } from 'lucide-react';

export type Program = {
  id: string;
  title: string;
  audience: 'student' | 'professional';
  kind: 'training' | 'internship';
  description: string;
  outcomes: string;
  weeklyRoadmap?: string;
  sampleChallenge?: string;
  weeks: number;
  seats: number;
  fee: number;
  deadline: string;
};

const audiences = { all: 'All programs', student: 'College students', professional: 'Professionals' } as const;
type Audience = keyof typeof audiences;

const portalChallenge = `### Help a learner find the right moment in a video

A learner remembers a concept from a lesson but can’t find where the instructor explained it. Build a small tool that suggests relevant timestamps using a sample transcript.

**Your brief**

- Accept a learner’s question and return up to three timestamps with supporting transcript excerpts.
- Say when the transcript doesn’t provide enough evidence.
- Use a public or synthetic transcript and document any assumptions.

**Example deliverable**

A short prototype demo, a one-page design note, and three test cases covering a clear match, an ambiguous question, and a question the transcript cannot answer.`;

export function ProgramMarkdown({ children }: { children: string }) {
  return <div className="program-markdown">
    <Markdown skipHtml disallowedElements={['img']} components={{
      h1: ({ children }) => <h4>{children}</h4>,
      h2: ({ children }) => <h4>{children}</h4>,
      h3: ({ children }) => <h4>{children}</h4>,
    }}>{children}</Markdown>
  </div>;
}

export function ProgramTextField({ name, label, value = '', required = true, maxLength, placeholder, hint }: {
  name: string; label: string; value?: string; required?: boolean; maxLength?: number; placeholder?: string; hint?: string;
}) {
  const [draft, setDraft] = useState(value);
  return <div className="program-editor">
    <label>{label}{!required && ' (optional)'}<textarea name={name} value={draft} required={required} maxLength={maxLength}
      placeholder={placeholder} onChange={event => setDraft(event.target.value)} /></label>
    {hint && <p className="muted">{hint}</p>}
    <p className="muted">Markdown supported. Use headings, lists, links, and bold text.</p>
    <details><summary>Preview {label.toLowerCase()}</summary>{draft.trim() ? <ProgramMarkdown>{draft}</ProgramMarkdown> : <p className="muted">Add text to see a preview.</p>}</details>
  </div>;
}

export function ProgramCatalog({ programs, status, retry, selected, select, application, formatFee }: {
  programs: Program[];
  status: 'loading' | 'ready' | 'error';
  retry: () => void;
  selected: Program | null;
  select: (program: Program | null) => void;
  application: ReactNode;
  formatFee: (value: number) => string;
}) {
  const [filter, setFilter] = useState<Audience>('all');
  const applicationHeading = useRef<HTMLHeadingElement>(null);
  const applyTrigger = useRef<HTMLButtonElement>(null);
  const visible = programs.filter(program => filter === 'all' || program.audience === filter);
  useEffect(() => {
    applicationHeading.current?.focus();
  }, [selected?.id]);

  return <section id="programs" className="programs" aria-labelledby="programs-title">
    <p className="eyebrow">INDUSTRY LAB PROGRAMS</p>
    <h2 id="programs-title">Choose your engineering program</h2>
    <p className="program-intro">Compare open cohorts, explore what you’ll build and learn, and apply when you’re ready.</p>
    <details className="program-details portal-challenge">
      <summary>Try a sample engineering challenge</summary>
      <p className="muted">This VLearn-inspired example is for exploration. You can apply without completing it.</p>
      <ProgramMarkdown>{portalChallenge}</ProgramMarkdown>
    </details>
    <div className="program-filters" role="group" aria-label="Filter by audience">
      {(Object.keys(audiences) as Audience[]).map(audience => <button key={audience} type="button"
        aria-pressed={filter === audience} onClick={() => setFilter(audience)}>{audiences[audience]}</button>)}
    </div>
    {status === 'loading' ? <p role="status">Loading open cohorts…</p> : status === 'error' ?
      <div className="program-empty" role="status"><p>Programs couldn’t load. Please try again.</p><button onClick={retry}>Try again</button></div> : <>
        <p className="program-count" role="status">{visible.length} open {visible.length === 1 ? 'program' : 'programs'}</p>
        {!visible.length && <div className="program-empty">
          <p>{filter === 'all' ? 'No cohorts are accepting applications right now.' : 'No open programs for this audience right now.'}</p>
          {filter !== 'all' && <button className="outline" onClick={() => setFilter('all')}>Show all programs</button>}
        </div>}
        <div className="program-grid">
          {visible.map(program => {
            const description = program.description.trim();
            const paragraphBreak = /\r?\n[ \t]*\r?\n/.exec(description);
            const firstParagraph = paragraphBreak ? description.slice(0, paragraphBreak.index) : description;
            const intro = firstParagraph.length <= 240 && !/\n|^`/.test(firstParagraph) ? firstParagraph : '';
            const body = intro ? description.slice(intro.length).trimStart() : description;
            const date = new Date(program.deadline);
            const deadline = Number.isNaN(date.getTime()) ? program.deadline :
              new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
            return <article className="program-card" key={program.id}>
              <p className="program-kind">{program.kind === 'training' ? 'Guided training' : 'Company internship'} · {audiences[program.audience]}</p>
              <h3>{program.title}</h3>
              <ProgramMarkdown>{intro}</ProgramMarkdown>
              <dl className="program-facts">
                <div><dt><Clock aria-hidden="true" /> Duration</dt><dd>{program.weeks} {program.weeks === 1 ? 'week' : 'weeks'}</dd></div>
                <div><dt><Users aria-hidden="true" /> Cohort capacity</dt><dd>{program.seats} seats</dd></div>
                <div><dt><CalendarDays aria-hidden="true" /> Apply by</dt><dd><time dateTime={program.deadline}>{deadline}</time></dd></div>
              </dl>
              <details className="program-details">
                <summary>Program details and outcomes</summary>
                {body && <ProgramMarkdown>{body}</ProgramMarkdown>}
                <h4>What you’ll learn</h4>
                <ProgramMarkdown>{program.outcomes}</ProgramMarkdown>
              </details>
              {program.weeklyRoadmap?.trim() && <details className="program-details program-roadmap">
                <summary>Engineering journey / weekly roadmap</summary>
                <ProgramMarkdown>{program.weeklyRoadmap}</ProgramMarkdown>
              </details>}
              {program.sampleChallenge?.trim() && <details className="program-details">
                <summary>Explore a sample challenge</summary>
                <p className="muted">See the kind of work you might do. Your cohort will receive its own project brief.</p>
                <ProgramMarkdown>{program.sampleChallenge}</ProgramMarkdown>
              </details>}
              <div className="program-card-actions">
                <div><span>Program fee</span><strong>{formatFee(program.fee)}</strong></div>
                <button type="button" aria-label={`Apply for ${program.title}`} onClick={event => {
                  applyTrigger.current = event.currentTarget;
                  select(program);
                  if (selected?.id === program.id) applicationHeading.current?.focus();
                }}>Apply now <ArrowRight size={17} aria-hidden="true" /></button>
              </div>
            </article>;
          })}
        </div>
      </>}
    {selected && <article className="program-application" aria-labelledby="program-application-title">
      <p className="eyebrow">APPLICATION</p>
      <h3 id="program-application-title" tabIndex={-1} ref={applicationHeading}>Apply for {selected.title}</h3>
      <button className="outline" type="button" onClick={() => { select(null); applyTrigger.current?.focus(); }}>Close application</button>
      {application}
    </article>}
  </section>;
}
