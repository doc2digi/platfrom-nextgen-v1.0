import { FormEvent, useEffect, useState } from 'react';
import { ArrowRight, BookOpen, Building2, CheckCircle2, ChevronDown, Clock3, Download, FileQuestion, GraduationCap, Inbox, LifeBuoy, MessageCircle, Plus, Search, Send, Sparkles, Tag, Video, X } from 'lucide-react';
import { SupportTicket, TicketCategory, TicketPriority } from '../../../../../packages/domain/src/admin/types';
import { SupportService } from '../../../../../packages/infrastructure/src/client/supportService';
import { getLearnerLibrary, type LearnerLibraryLesson } from '../../../../../packages/infrastructure/src/client/learnerLibraryService';
import { handlerQueues, canHandleTicket } from '../../../../../packages/infrastructure/src/server/supportPolicy';
import { OrganizationService } from '../../../../../packages/infrastructure/src/client/organizationService';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';

const topics = [
  { id: 'lms', label: 'LMS & Canvas', note: 'Launch and grade sync', icon: GraduationCap, tone: 'orange' },
  { id: 'video', label: 'Video & captions', note: 'Import and playback', icon: Video, tone: 'purple' },
  { id: 'export', label: 'Share & export', note: 'SCORM and embeds', icon: Download, tone: 'blue' },
  { id: 'billing', label: 'AI credits', note: 'Usage and billing', icon: Sparkles, tone: 'gold' },
];

export function SupportCenterScreen() {
  const { user, displayName, email, accountAccess } = useAuth();
  const actor = { uid: user?.uid || '', email, displayName, role: accountAccess.role, orgId: accountAccess.orgId };
  const hasQueue = handlerQueues(actor).length > 0;
  const [tab, setTab] = useState<'guides' | 'tickets'>('guides');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(tickets[0]?.id || null);
  const [busy, setBusy] = useState(false);
  const [issueType, setIssueType] = useState<'system' | 'lesson'>('system');
  const [deploymentId, setDeploymentId] = useState('');
  const [lessons, setLessons] = useState<LearnerLibraryLesson[]>([]);
  const [reply, setReply] = useState('');
  const [modal, setModal] = useState(false);
  const [subject, setSubject] = useState('');
  const [ticketCategory, setTicketCategory] = useState<TicketCategory>('lms_integration');
  const [priority, setPriority] = useState<TicketPriority>('medium');
  const [message, setMessage] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [organization, setOrganization] = useState<Awaited<ReturnType<typeof OrganizationService.getCurrentOrganization>>>(null);
  const articles = SupportService.getKnowledgeArticles(query, category);
  const selectedTicket = tickets.find((ticket) => ticket.id === selectedId);
  const handlesSelected = Boolean(selectedTicket && canHandleTicket(actor, selectedTicket));
  const ownsLock = Boolean(selectedTicket?.lock?.uid === actor.uid && selectedTicket.lock.expiresAt > Date.now());
  const terminal = selectedTicket?.status === 'resolved' || selectedTicket?.status === 'closed';
  const refresh = async () => {
    const next = await SupportService.getTickets();
    setTickets(next); setSelectedId(id => next.some(ticket => ticket.id === id) ? id : next[0]?.id || null);
  };
  const notify = (text: string) => { setToast(text); window.setTimeout(() => setToast(null), 6000); };
  useEffect(() => {
    let live = true;
    const load = async () => { try { const next = await SupportService.getTickets(); if (live) { setTickets(next); setSelectedId(id => next.some(ticket => ticket.id === id) ? id : next[0]?.id || null); } } catch (error) { if (live) setToast((error as Error).message); } };
    void load(); const interval = window.setInterval(load, 15000);
    return () => { live = false; window.clearInterval(interval); };
  }, [user?.uid, accountAccess.role, accountAccess.orgId]);
  useEffect(() => {
    if (!selectedId || !ownsLock || terminal) return;
    const interval = window.setInterval(() => { void SupportService.action(selectedId, 'claim').then(refresh).catch(error => notify(error.message)); }, 60000);
    return () => window.clearInterval(interval);
  }, [selectedId, ownsLock, terminal]);
  useEffect(() => { let live = true; void OrganizationService.getCurrentOrganization().then(org => live && setOrganization(org)).catch(() => live && setOrganization(null)); return () => { live = false; }; }, [email]);
  useEffect(() => { let live = true; if (accountAccess.role.endsWith('_learner')) void getLearnerLibrary().then(library => { if (live) setLessons([...new Map([...library.enrolled, ...library.discoverable].map(lesson => [lesson.deploymentId, lesson])).values()]); }).catch(error => live && setToast(error.message)); return () => { live = false; }; }, [user?.uid, accountAccess.role]);
  const run = async (task: () => Promise<void>) => { setBusy(true); try { await task(); } catch (error) { notify((error as Error).message); } finally { setBusy(false); } };
  const createTicket = (event: FormEvent) => {
    event.preventDefault(); if (!subject.trim() || !message.trim() || busy) return;
    void run(async () => {
      const created = await SupportService.createTicket({ subject: subject.trim(), category: ticketCategory, priority, initialMessage: message.trim(), issueType, deploymentId });
      await refresh(); setSelectedId(created.id); setSubject(''); setMessage(''); setModal(false); setTab('tickets'); notify(`Ticket #${created.ticketNumber} created.${created.notificationStatus === 'failed' ? ' Email delivery failed; use Retry email.' : ''}`);
    });
  };
  const ticketAction = (action: 'claim' | 'release' | 'resolve' | 'escalate' | 'retry-email') => {
    if (!selectedId || busy) return;
    void run(async () => { const updated = await SupportService.action(selectedId, action, action === 'escalate' ? reply.trim() : undefined); await refresh(); if (action === 'escalate') setReply(''); notify(updated.notificationStatus === 'failed' ? 'Ticket updated. Email delivery failed; use Retry email.' : 'Ticket updated.'); });
  };
  const sendReply = (event: FormEvent) => {
    event.preventDefault(); if (!selectedId || !reply.trim() || busy) return;
    void run(async () => { await SupportService.action(selectedId, 'reply', reply.trim()); await refresh(); setReply(''); notify('Reply sent.'); });
  };

  return <div className="help-page" data-testid="support-center-screen">
    {toast && <div className="help-toast" role="status"><CheckCircle2 size={18} />{toast}</div>}
    <section className="help-hero"><div className="help-hero__glow" /><div className="help-hero__content"><div className="help-eyebrow"><LifeBuoy size={15} />VLearn Help Center</div><h1>How can we help?</h1><p>Find quick answers, follow a step-by-step guide, or get personal help from our support team.</p><label className="help-search"><Search size={20} /><span className="sr-only">Search help articles</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search for Canvas, captions, sharing…" />{query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search"><X size={17} /></button>}</label></div></section>

    <div className="help-nav"><div className="help-tabs" role="tablist" aria-label="Help center sections"><button role="tab" aria-selected={tab === 'guides'} className={tab === 'guides' ? 'is-active' : ''} onClick={() => setTab('guides')}><BookOpen size={17} />Guides</button><button role="tab" aria-selected={tab === 'tickets'} className={tab === 'tickets' ? 'is-active' : ''} onClick={() => setTab('tickets')}><Inbox size={17} />{hasQueue ? 'Support inbox' : 'My tickets'} <span>{tickets.length}</span></button></div><button className="help-primary" onClick={() => setModal(true)}><MessageCircle size={15} />Contact support</button></div>

    {tab === 'guides' && <div className="help-guides">
      {!query && <section><div className="help-section-heading"><h2>Browse by topic</h2><p>Start with the area you need help with.</p></div><div className="help-topic-grid">{topics.map(({ id, label, note, icon: Icon, tone }) => <button key={id} onClick={() => setCategory(id)} className={`help-topic ${category === id ? 'is-active' : ''}`}><span className={`help-topic__icon help-topic__icon--${tone}`}><Icon size={19} /></span><strong>{label}</strong><small>{note}</small></button>)}</div></section>}
      <div className="help-content-grid"><section><div className="help-list-heading"><div><h2>{query ? `Results for “${query}”` : category === 'all' ? 'Popular guides' : topics.find((item) => item.id === category)?.label}</h2><p>{articles.length} {articles.length === 1 ? 'guide' : 'guides'} available</p></div>{category !== 'all' && <button onClick={() => setCategory('all')}>View all guides</button>}</div><div className="help-article-list">{articles.length === 0 ? <div className="help-empty"><Search size={25} /><h3>No guides found</h3><p>Try a different phrase or contact support.</p></div> : articles.map((article) => { const open = expanded === article.id; const Icon = article.category === 'lms' ? GraduationCap : article.category === 'video' ? Video : article.category === 'export' ? Download : Sparkles; return <article className="help-article" key={article.id}><button className="help-article__trigger" aria-expanded={open} onClick={() => setExpanded(open ? null : article.id)}><span className="help-article__icon"><Icon size={17} /></span><span><strong>{article.title}</strong><small>{article.summary}</small></span><ChevronDown className={open ? 'is-open' : ''} size={18} /></button>{open && <div className="help-article__body"><p>{article.content}</p><ol>{article.steps.map((step, index) => <li key={step}><b>{index + 1}</b><span>{step}</span></li>)}</ol><div className="help-tags"><Tag size={13} />{article.tags.join(' · ')}</div></div>}</article>; })}</div></section>
        <aside className="help-aside"><div className="help-contact-card"><span className="help-contact-card__icon"><MessageCircle size={19} /></span><h3>Still need help?</h3><p>Tell us what’s blocking you. Workspace details are attached automatically so we can help faster.</p><button onClick={() => setModal(true)}>Open a support ticket <ArrowRight size={15} /></button><small><Clock3 size={13} />Typical response within one business day</small></div><div className="help-workspace-card"><Building2 size={17} /><div><strong>{organization?.name || 'Personal workspace'}</strong><p>{organization ? 'Learner system issues go to organization support; lesson questions go to the lesson creator. Creator tickets go to the organization admin.' : 'System issues go to platform support; learner lesson questions go to the lesson creator.'}</p></div></div></aside>
      </div>
    </div>}

    {tab === 'tickets' && <div className="help-ticket-layout"><section><div className="help-list-heading"><div><h2>Your conversations</h2><p>Track replies and updates.</p></div><button onClick={() => setModal(true)}><Plus size={14} />New</button></div><div className="help-ticket-list">{tickets.length === 0 ? <div className="help-empty"><FileQuestion size={25} /><h3>No support tickets yet</h3><button onClick={() => setModal(true)}>Ask us a question</button></div> : tickets.map((ticket) => <button key={ticket.id} onClick={() => setSelectedId(ticket.id)} className={`help-ticket-card ${ticket.id === selectedId ? 'is-active' : ''}`}><span>#{ticket.ticketNumber}<em>{ticket.status.replace('_', ' ')}</em></span><strong>{ticket.subject}</strong><small>{ticket.messages.at(-1)?.text}</small></button>)}</div></section><section className="help-thread">{selectedTicket ? <><header><small>Ticket #{selectedTicket.ticketNumber} · {selectedTicket.category.replace('_', ' ')}</small><h3>{selectedTicket.subject}</h3><p>{selectedTicket.userName} | {selectedTicket.queueKey?.split(':')[0].replaceAll('_', ' ')}</p>
        {selectedTicket.parentTicketId && <p>Escalation of ticket {selectedTicket.parentTicketId}</p>}
        {selectedTicket.escalationTicketId && <p>Platform escalation: {selectedTicket.escalationTicketId}</p>}
        {selectedTicket.lock && selectedTicket.lock.expiresAt > Date.now() && <p role="status">Working: {selectedTicket.lock.name}{ownsLock ? ' (you)' : ' - ticket locked'}</p>}
        {handlesSelected && !terminal && <div className="help-modal__actions">
          {!ownsLock ? <button disabled={busy || Boolean(selectedTicket.lock && selectedTicket.lock.expiresAt > Date.now())} onClick={() => ticketAction('claim')}>Claim ticket</button> : <><button disabled={busy} onClick={() => ticketAction('release')}>Release ticket</button><button disabled={busy} onClick={() => ticketAction('resolve')}>Resolve ticket</button>{accountAccess.role === 'organization_support' && selectedTicket.queueKey?.startsWith('organization_support:') && !selectedTicket.escalationTicketId && <button disabled={busy || !reply.trim()} onClick={() => ticketAction('escalate')}>Create platform escalation</button>}</>}
        </div>}
        {['failed', 'pending'].includes(selectedTicket.notificationStatus || '') && <p role="alert">{selectedTicket.notificationStatus === 'failed' ? 'Email delivery failed.' : 'Email delivery is pending.'} <button disabled={busy} onClick={() => ticketAction('retry-email')}>Retry email</button></p>}
        </header><div className="help-messages">{selectedTicket.messages.map((item) => <div key={item.id} className={`help-message help-message--${item.sender}`}><small><b>{item.senderName}</b>{new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small><p>{item.text}</p></div>)}</div><form className="help-reply" onSubmit={sendReply}><textarea disabled={busy || terminal || (handlesSelected && !ownsLock)} maxLength={4000} aria-label="Reply" rows={3} value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Write a reply…" /><button disabled={busy || terminal || !reply.trim() || (handlesSelected && !ownsLock)}><Send size={14} />Send reply</button></form></> : <div className="help-empty"><Inbox size={30} /><h3>Select a conversation</h3></div>}</section></div>}

    {modal && <div className="help-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="help-modal-title"><div className="help-modal"><div className="help-modal__header"><div><span><LifeBuoy size={19} /></span><h2 id="help-modal-title">Contact support</h2><p>Share a few details and we’ll take it from here.</p></div><button onClick={() => setModal(false)} aria-label="Close"><X size={19} /></button></div><form onSubmit={createTicket}><label>Issue type<select value={issueType} onChange={event => setIssueType(event.target.value as 'system' | 'lesson')}><option value="system">System / account issue</option><option value="lesson">Lesson / learning question</option></select></label>
        {issueType === 'lesson' && accountAccess.role.endsWith('_learner') && <label>Lesson<select required value={deploymentId} onChange={event => setDeploymentId(event.target.value)}><option value="">Select a lesson</option>{lessons.map(lesson => <option key={lesson.deploymentId} value={lesson.deploymentId}>{lesson.title}</option>)}</select></label>}
        <label>Subject<input required maxLength={120} value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="What do you need help with?" /></label><div className="help-form-row"><label>Topic<select value={ticketCategory} onChange={(event) => setTicketCategory(event.target.value as TicketCategory)}><option value="lms_integration">LMS / Canvas</option><option value="video_playback">Video & captions</option><option value="ai_generation">AI generation</option><option value="billing_credits">Billing & credits</option><option value="general">Something else</option></select></label><label>Impact<select value={priority} onChange={(event) => setPriority(event.target.value as TicketPriority)}><option value="low">I have a question</option><option value="medium">It’s slowing me down</option><option value="high">I’m blocked</option><option value="urgent">Service is unavailable</option></select></label></div><label>Details<textarea required rows={5} maxLength={4000} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="What happened, and what were you trying to do?" /><small>{message.length}/4000</small></label><div className="help-modal__actions"><button type="button" onClick={() => setModal(false)}>Cancel</button><button className="help-primary" type="submit" disabled={busy}>Send to support <ArrowRight size={15} /></button></div></form></div></div>}
  </div>;
}
