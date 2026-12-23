import { useEffect, useState } from 'react';
import { ArrowLeft, ChevronRight, Ellipsis, Save, Sparkles, Eye, PanelRightClose, PanelRightOpen, ClipboardList, Settings2, ListTree, X, Star, Link2, UserRoundPlus, Undo2, Redo2, FileJson2 } from 'lucide-react';
import { BlockFields, StudentPage } from '../../../../packages/runtimes/learning/src/blockRegistry';
import { CourseNavigator } from './CourseNavigator';
import { children, metadataFields, type Course, type CourseNode } from '../../../../packages/domain/src/course/courseModel';
import { LearningObjectives } from './LearningObjectives';
import { StudioConflict } from '../../../../packages/infrastructure/src/course/courseRepository';
import { ObjectiveMapping } from './ObjectiveMapping';
import { PageJsonPanel } from './PageJsonPanel';
import { PageShare, replaceStudioEditorUrl, studioPageLink } from './PageShare';
import { WritingCanvas } from './WritingCanvas';
import { StudioAssistant } from './StudioAssistant';
import { BlockAIAssistant } from './BlockAIAssistant';
import { registry } from '../../../../packages/runtimes/learning/src/blockRegistry';
import { review, type Issue } from './qualityReview';
import { useDraft } from './useDraft';
import { learnerModuleContext } from '../../../../packages/runtimes/learning/src/learnerModuleContext';
import './courseEditor.css';

export function StudioHeader({ children, home }: { children?: React.ReactNode; home?: () => void }) {
  return <header className="studio-top">
    {home ? <button type="button" className="studio-back studio-home-back" onClick={home}><ArrowLeft size={17}/> Studio home</button>
      : <a href="/" className="studio-back"><ArrowLeft size={17}/> Academy</a>}
    <div className="studio-brand"><span className="studio-logo">C</span><span>Academy <strong>Studio</strong></span></div>
    {children}
  </header>;
}

export function CourseEditor({ uid, initial, home, reload, saveCopy }: {
  uid: string; initial: Course; home: () => void; reload: () => Promise<void>; saveCopy: (course: Course) => Promise<void>;
}) {
  const draft = useDraft(uid, initial);
  const { course, change } = draft;
  const [selected, setSelected] = useState(() => {
    const query = new URLSearchParams(location.search);
    if (query.get('course') === initial.id) {
      const pageId = query.get('page');
      const nodeId = query.get('node');
      if (pageId && initial.nodes.some(node => node.id === pageId && node.kind === 'page')) return pageId;
      if (nodeId && (nodeId === initial.id || initial.nodes.some(node => node.id === nodeId))) return nodeId;
    }
    return initial.nodes.find(node => node.kind === 'page')?.id ?? initial.id;
  });
  const [blockId, setBlock] = useState('');
  const [lastPageId, setLastPageId] = useState(selected);
  const [view, setView] = useState('Design');
  const [device, setDevice] = useState('Desktop');
  const [recovery, setRecovery] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [jsonOpen, setJsonOpen] = useState(false);
  const [blockAI, setBlockAI] = useState('');
  const [inspectorTab, setInspectorTab] = useState<'settings' | 'ai' | 'objectives'>('settings');
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(() => {
    const selectedNode = initial.nodes.find(node => node.id === selected);
    return window.innerWidth > 780 && (selectedNode?.kind !== 'page' || selectedNode.blocks.length > 0);
  });
  const [toolsOpen, setToolsOpen] = useState(false);
  const [sharedPage, setSharedPage] = useState('');
  const [notice, setNotice] = useState('');
  const favoritesKey = 'academy:studio:favorites:' + uid + ':' + initial.id;
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(favoritesKey) || '[]');
      return Array.isArray(stored) ? stored.filter((item): item is string => typeof item === 'string') : [];
    } catch { return []; }
  });
  const node = course.nodes.find(item => item.id === selected);
  const page = node?.kind === 'page' ? node : undefined;
  const addressPageId = page?.id;
  const addressNodeId = addressPageId ? undefined : node?.id ?? course.id;
  useEffect(() => {
    replaceStudioEditorUrl({ courseId: course.id, pageId: addressPageId, nodeId: addressNodeId });
  }, [course.id, addressPageId, addressNodeId]);
  const blankPage = view === 'Design' && !!page && !page.blocks.length;
  const block = page?.blocks.find(item => item.id === blockId);
  const editable = course.status === 'draft' && !course.archived && !recovery;
  const issues = review(course);
  const { undo, redo } = draft;
  useEffect(() => {
    function togglePreview(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.isComposing ||
        event.code !== 'KeyP' || !event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return;
      if (event.target instanceof Element && event.target.closest('dialog[open], [role="dialog"]')) return;
      event.preventDefault();
      setView(current => current === 'Student preview' ? 'Design' : 'Student preview');
    }
    window.addEventListener('keydown', togglePreview);
    return () => window.removeEventListener('keydown', togglePreview);
  }, []);
  useEffect(() => {
    if (!editable || view !== 'Design') return;
    function handleUndo(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== 'z') return;
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, [contenteditable=true]') && !event.target.closest('.cv-write-input')) return;
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    }
    window.addEventListener('keydown', handleUndo);
    return () => window.removeEventListener('keydown', handleUndo);
  }, [editable, view, undo, redo]);
  function orderedPages(parentId: string): CourseNode[] {
    return children(course, parentId).flatMap(child => child.kind === 'page' ? [child] : orderedPages(child.id));
  }
  const pageChoices = orderedPages(course.id);
  const previewPage = page ?? pageChoices[0];
  const pageNavigation = {
    pageHref: (pageId: string) => pageChoices.some(item => item.id === pageId) ? studioPageLink({ courseId: course.id, pageId }) : undefined,
    openPage: (pageId: string) => { setSelected(pageId); setLastPageId(pageId); setBlock(''); },
  };
  function select(next: string, nextBlock = '') {
    if (page) setLastPageId(page.id);
    setSelected(next); setNotice(''); setSharedPage(''); setJsonOpen(false); setBlock(nextBlock); setBlockAI(''); setInspectorTab('settings'); setView('Design');
    if (window.innerWidth <= 780) setOutlineOpen(false);
  }
  function closeSettings() {
    const destination = pageChoices.find(item => item.id === lastPageId) ?? pageChoices[0];
    if (destination) {
      select(destination.id);
      return;
    }
    openOutline();
  }
  function openOutline() {
    select(course.id);
    setView('Course outline');
    setOutlineOpen(true);
    setInspectorOpen(false);
    setAiOpen(false);
  }
  function openIssue(issue: Issue) {
    if (issue.target === 'outline') {
      openOutline();
      return;
    }
    select(issue.nodeId ?? course.id, issue.blockId);
    if (issue.target === 'objectives' || issue.blockId) {
      setInspectorOpen(true);
      if (issue.target === 'objectives') setInspectorTab('objectives');
    }
  }
  function changeNode(next: CourseNode) {
    change({ ...course, nodes: course.nodes.map(item => item.id === next.id ? { ...next, updatedAt: Date.now() } : item) });
  }
  function recover(operation: () => Promise<void>) {
    setRecovery(true);
    void operation().finally(() => setRecovery(false));
  }

  function toggleFavorite(pageId: string) {
    const next = favorites.includes(pageId) ? favorites.filter(id => id !== pageId) : [...favorites, pageId];
    setFavorites(next);
    try { localStorage.setItem(favoritesKey, JSON.stringify(next)); }
    catch { setNotice('Favorites could not be saved in this browser.'); }
  }

  const documentTitle = node ? node.title || 'Untitled ' + node.kind : '';
  const canSave = editable && draft.dirty && !draft.saving && !draft.error;
  const saved = !draft.dirty && !draft.saving;

  return <div className={'studio-shell cv-document-workspace' + (blankPage ? ' cv-document-blank' : '') + (view === 'Student preview' ? ' cv-full-preview' : '')}>
    <header className="cv-author-toolbar">
      <div className="cv-author-context">
        <button type="button" className="cv-author-home" aria-label="Studio home" title="Studio home" onClick={() => {
          if (!draft.dirty || (!draft.saving && window.confirm('Discard unsaved changes and return home?'))) home();
        }}><ArrowLeft size={16}/></button>
        <button type="button" aria-expanded={outlineOpen && view !== 'Student preview'} aria-controls="studio-course-outline" onClick={() => {
          if (view === 'Student preview') { setView('Design'); setOutlineOpen(true); }
          else setOutlineOpen(!outlineOpen);
          if (window.innerWidth <= 780) setInspectorOpen(false);
        }}><ListTree size={16}/> Outline</button>
        <div className="cv-author-breadcrumb" aria-label="Current location">
          <span className={node ? undefined : 'cv-document-course-title'} title={course.title}>{course.title || 'Untitled course'}</span>
          {node && <><ChevronRight size={13} aria-hidden="true"/><strong className="cv-document-course-title" title={documentTitle}>{documentTitle}</strong></>}
        </div>
        <span className="cv-author-save-status" data-state={draft.error ? 'error' : draft.dirty ? 'dirty' : 'saved'} role="status">
          <span aria-hidden="true"/>{draft.saving ? 'Saving…' : draft.error ? 'Save failed' : draft.dirty ? 'Unsaved' : 'Saved'}</span>
      </div>
      <div className="cv-author-actions">
        {editable && view === 'Design' && <>
          <div className="cv-author-history" role="group" aria-label="Edit history">
            <button type="button" aria-label="Undo" title="Undo" disabled={!draft.canUndo} onClick={undo}><Undo2 size={16}/></button>
            <button type="button" aria-label="Redo" title="Redo" disabled={!draft.canRedo} onClick={redo}><Redo2 size={16}/></button>
          </div>
          <button type="button" aria-label={inspectorOpen ? 'Hide inspector' : 'Show inspector'} title={inspectorOpen ? 'Hide inspector' : 'Show inspector'}
            aria-expanded={inspectorOpen} onClick={() => { setInspectorOpen(!inspectorOpen); if (window.innerWidth <= 780) setOutlineOpen(false); }}>
            {inspectorOpen ? <PanelRightClose size={17}/> : <PanelRightOpen size={17}/>}
          </button>
        </>}
        {editable && <button type="button" className="cv-author-ai" aria-expanded={aiOpen && view === 'Design'}
          onClick={() => { setView('Design'); setJsonOpen(false); setAiOpen(value => view !== 'Design' || !value); }}>
          <Sparkles size={15}/> {page ? 'AI Write' : 'AI'}
        </button>}
        <button type="button" className="cv-author-preview" aria-keyshortcuts="Alt+Shift+P" title="Toggle preview (Alt+Shift+P)"
          aria-pressed={view === 'Student preview'} onClick={() => setView(current => current === 'Student preview' ? 'Design' : 'Student preview')}>
          <Eye size={15}/> Preview <kbd className="cv-preview-shortcut" aria-hidden="true">Alt+Shift+P</kbd>
        </button>
        <div className="cv-author-overflow" onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) { setToolsOpen(false); setSharedPage(''); }
        }} onKeyDown={event => {
          if (event.key === 'Escape') {
            setToolsOpen(false); setSharedPage('');
            event.currentTarget.querySelector<HTMLButtonElement>('button')?.focus();
          }
        }}>
          <button type="button" aria-label="More actions" title="More actions" aria-expanded={toolsOpen || !!sharedPage}
            onClick={() => { setSharedPage(''); setToolsOpen(!toolsOpen && !sharedPage); }}><Ellipsis size={19}/></button>
          {toolsOpen && <div className="cv-author-menu" role="group" aria-label="Course and page actions">
            <button type="button" disabled={!canSave} onClick={() => { setToolsOpen(false); void draft.save(); }}><Save size={15}/> Save</button>
            {page && view === 'Design' && <>
              <button type="button" onClick={() => { setToolsOpen(false); setSharedPage(page.id); }}><UserRoundPlus size={15}/> Share</button>
              <button type="button" onClick={() => {
                setToolsOpen(false);
                const link = studioPageLink({ courseId: course.id, pageId: page.id });
                if (navigator.clipboard) void navigator.clipboard.writeText(link).then(() => setNotice('Page link copied.')).catch(() => setNotice(link));
                else setNotice(link);
              }}><Link2 size={15}/> Copy page link</button>
              <button type="button" onClick={() => { toggleFavorite(page.id); setToolsOpen(false); }}><Star size={15}/>
                {favorites.includes(page.id) ? 'Remove from favorites' : 'Add to favorites'}</button>
            </>}
            {page && editable && <button type="button" aria-expanded={jsonOpen} onClick={() => {
              setToolsOpen(false); setView('Design'); setAiOpen(false); setJsonOpen(value => !value);
            }}><FileJson2 size={15}/> Page JSON</button>}
            <button type="button" onClick={() => { setToolsOpen(false); setView('Quality review'); }}><ClipboardList size={15}/> Review</button>
            <button type="button" onClick={() => { setToolsOpen(false); select(course.id); }}><Settings2 size={15}/> Course settings</button>
          </div>}
          {page && view === 'Design' && sharedPage === page.id && <div className="cv-author-share">
            <button autoFocus type="button" aria-label="Close sharing" onClick={() => setSharedPage('')}><X size={16}/></button>
            <PageShare address={{ authorId: uid, courseId: course.id, pageId: page.id }} dirty={draft.dirty}/>
          </div>}
        </div>
      </div>
    </header>
    {notice && <p className="cv-page-notice" role="status">{notice}</p>}
    {draft.error && <div className="studio-warning" role="alert">{draft.error.message} <div className="studio-actions">
      {draft.error instanceof StudioConflict ? <>
        <button disabled={recovery} onClick={() => { if (window.confirm('Discard unsaved edits and reload?')) recover(reload); }}>Reload saved course</button>
        <button disabled={recovery} onClick={() => recover(() => saveCopy(course))}>Save as new draft</button>
      </> : <button onClick={() => void draft.save()}>Retry save</button>}</div></div>}
    <div className={'cv-document-grid' + (!outlineOpen ? ' outline-hidden' : '') + (!inspectorOpen ? ' inspector-hidden' : '')}>
      {view !== 'Student preview' && (outlineOpen || inspectorOpen) && <button type="button" className="cv-document-panel-backdrop"
        aria-label="Close side panel" onClick={() => { setOutlineOpen(false); setInspectorOpen(false); }}/>}
      <aside id="studio-course-outline" className={'cv-document-outline' + (outlineOpen ? ' is-open' : '')} aria-label="Course outline"
        onKeyDown={event => { if (event.key === 'Escape') setOutlineOpen(false); }}>
        <button type="button" className="cv-document-panel-close" aria-label="Close outline" onClick={() => setOutlineOpen(false)}><X size={20}/></button>
        {favorites.length > 0 && <div className="cv-page-favorites"><strong>Favorites</strong>{favorites.map(id => {
          const favorite = course.nodes.find(item => item.id === id && item.kind === 'page');
          return favorite ? <button type="button" key={id} onClick={() => select(id)}>{favorite.icon ?? '?'} {favorite.title || 'Untitled page'}</button> : null;
        })}</div>}
        <CourseNavigator course={course} selected={selected} select={select} change={change} editable={editable}
          issues={new Set(issues.flatMap(issue => issue.nodeId ? [issue.nodeId] : []))}/>
      </aside>
      <main className="cv-document-main">
        {page && editable && view === 'Design' && jsonOpen && <PageJsonPanel key={page.id} course={course} page={page}
          change={next => { changeNode(next); setBlock(''); }} close={() => setJsonOpen(false)}/>}
        {editable && view === 'Design' && aiOpen && <div className="studio-design-ai-panel"><div className="studio-design-ai-heading"><Sparkles size={18}/><strong>AI Co-Designer</strong><button type="button" onClick={() => setAiOpen(false)}>Close</button></div><StudioAssistant key={page?.id ?? 'course'} uid={uid} course={course} page={page} saved={saved} apply={change}/></div>}
        {view === 'Quality review' ? <div className="studio-review">
          <div className="cv-document-panel-heading"><h2>Quality review</h2>
            <button type="button" onClick={() => setView('Design')}>Back to editor</button>
          </div>
          {issues.length ? (['Blocker', 'Warning', 'Suggestion'] as const).map(severity => {
            const group = issues.filter(issue => issue.severity === severity);
            return group.length > 0 && <section key={severity}>
              <h3>{severity}s ({group.length})</h3>
              {group.map((issue, index) => <button type="button" className="studio-check cv-review-issue" key={index} onClick={() => openIssue(issue)}>
                {issue.message} {issue.nodeId && <small>{course.nodes.find(item => item.id === issue.nodeId)?.title}</small>}
              </button>)}
            </section>;
          })
            : <p>No issues found by automated checks.</p>}
          <p>Publishing requires a separate approval and release workflow.</p>
        </div> : view === 'Student preview' ? <>
          <div className="cv-preview-toolbar"><button type="button" onClick={() => setView('Design')}>← Back to editor</button>
            {previewPage && pageChoices.length > 1 && <select aria-label="Preview page" value={previewPage.id}
              onChange={event => pageNavigation.openPage(event.target.value)}>
              {pageChoices.map(item => <option key={item.id} value={item.id}>{item.title || 'Untitled page'}</option>)}
            </select>}
            <div>{['Desktop', 'Tablet', 'Mobile'].map(item => <button type="button" key={item} className={item === device ? 'active' : ''} aria-pressed={item === device} onClick={() => setDevice(item)}>{item}</button>)}</div>
          </div>
          {previewPage ? <div className={'studio-preview cv-clean-preview ' + device.toLowerCase()}><StudentPage key={previewPage.id} page={previewPage}
            navigation={pageNavigation} moduleContext={learnerModuleContext(course, previewPage)}/></div> : <p>Add a page in the course outline to preview it.</p>}
        </> : view === 'Course outline' ? <div className="studio-canvas studio-form">
          <h2>Build your course</h2>
          <p>Use the outline to add a module, then add topics, sections, and lesson pages.</p>
          <div className="studio-actions"><button type="button" onClick={() => { setInspectorOpen(false); setOutlineOpen(true); }}>Open course outline</button></div>
          {editable && <StudioAssistant uid={uid} course={course} saved={saved} fieldAction="outline" apply={change}/>}
        </div> : page ? editable ? <WritingCanvas pages={pageChoices} focusTitle key={page.id} page={page} selected={blockId} select={id => { setBlock(id); setBlockAI(''); setInspectorTab('settings'); }} change={changeNode} openSettings={id => { setBlock(id); setInspectorTab('settings'); setInspectorOpen(true); }}
          openObjectives={() => { setBlock(''); setInspectorTab('objectives'); setInspectorOpen(true); if (window.innerWidth <= 780) setOutlineOpen(false); }}
          openAI={id => { if (id) { setBlock(id); setBlockAI(id); setInspectorTab('ai'); setInspectorOpen(true); } else setAiOpen(true); }}/>
          : <StudentPage key={page.id} page={page} navigation={pageNavigation} moduleContext={learnerModuleContext(course, page)}/>
          : <div className="studio-canvas studio-form">
            <div className="cv-document-panel-heading"><h2>{node ? node.kind[0].toUpperCase() + node.kind.slice(1) + ' settings' : 'Course settings'}</h2>
              <button type="button" onClick={closeSettings}><X size={15} aria-hidden="true"/> Close settings</button>
            </div>
            <fieldset disabled={!editable}>{node ? <>
              <label>Title<input value={node.title} onChange={event => changeNode({ ...node, title: event.target.value })}/></label>
              <label>Description<textarea value={node.description} onChange={event => changeNode({ ...node, description: event.target.value })}/></label>
              <LearningObjectives key={node.id} uid={uid} course={course} node={node} saved={saved} editable={editable} apply={change}/>
            </> : <>
              {Object.entries(metadataFields).map(([key, label]) => <label key={key}>{label}
                <input value={course[key as keyof typeof metadataFields]} onChange={event => change({ ...course, [key]: event.target.value })}/></label>)}
              <label>Description<textarea value={course.description} onChange={event => change({ ...course, description: event.target.value })}/></label>
              {editable && <StudioAssistant uid={uid} course={course} saved={saved} fieldAction="details" apply={change}/>}
              <LearningObjectives uid={uid} course={course} saved={saved} editable={editable} apply={change}/>
            </>}</fieldset>
          </div>}
      </main>
      {inspectorOpen && <aside className="cv-document-inspector studio-inspector" aria-label="Layout and block inspector"
        onKeyDown={event => { if (event.key === 'Escape') setInspectorOpen(false); }}>
        <button type="button" className="cv-document-panel-close" aria-label="Close inspector" onClick={() => setInspectorOpen(false)}><X size={20}/></button>
        <div className="studio-inspector-tabs">
          {(['settings','objectives','ai'] as const).map(tab => <button type="button" key={tab} className={inspectorTab === tab ? 'active' : ''} aria-pressed={inspectorTab === tab} onClick={() => { setInspectorTab(tab); if (tab === 'ai' && block) setBlockAI(block.id); }}>
            {tab === 'settings' ? <><Settings2 size={17}/>Design</> : tab === 'objectives' ? <><ClipboardList size={17}/>Objectives</> : <><Sparkles size={17}/>AI Assist</>}
          </button>)}
        </div>
        <div className="studio-inspector-inner">
          {page && editable && view === 'Design' ? (
            block ? (
              <>
                <div className="studio-inspector-block-heading">
                  <h3>{registry[block.kind]?.label ?? block.kind}</h3>
                </div>
                {inspectorTab === 'settings' ? (
                  <>
                    <div className="studio-inspector-section-label">Block content &amp; settings</div>
                    <div className="studio-inspector-fields">
                      <BlockFields block={block} pages={pageChoices} omitBody={block.kind === 'rich-text'} change={next => changeNode({ ...page, blocks: page.blocks.map(item => item.id === next.id ? next : item) })}/>
                    </div>
                    <button className="studio-inspector-ai-cta" type="button" onClick={() => { setBlockAI(block.id); setInspectorTab('ai'); }}>
                      <Sparkles size={16}/> Generate or improve with AI
                    </button>
                  </>
                ) : inspectorTab === 'objectives' ? (
                  <ObjectiveMapping objectives={course.objectives} value={block.objectiveIds} change={objectiveIds =>
                    changeNode({ ...page, blocks: page.blocks.map(item => item.id === block.id ? { ...item, objectiveIds, updatedAt: Date.now() } : item) })}/>
                ) : block.kind === 'assessment' ? (
                  <StudioAssistant key={block.id} uid={uid} course={course} page={page} target={block} saved={saved}
                    fieldAction="assessment" apply={next => { change(next); setInspectorTab('settings'); }}/>
                ) : (
                  <BlockAIAssistant key={blockAI || block.id} uid={uid} course={course} page={page} block={block}
                    saved={!draft.dirty && !draft.saving} close={() => setInspectorTab('settings')}
                    apply={next => changeNode({ ...page, blocks: page.blocks.map(item => item.id === next.id ? next : item) })}/>
                )}
              </>
            ) : inspectorTab === 'ai' ? (
              <>
                <h3>AI Co-Designer</h3>
                <p>Select a block to generate content for that block, or use the course-level assistant.</p>
                <button type="button" onClick={() => setAiOpen(true)}>Open course AI assistant</button>
              </>
            ) : (
              <>
                <h3>Layout &amp; blocks</h3>
                {inspectorTab === 'settings' && <p>Select a block to edit its settings.</p>}
                {inspectorTab === 'objectives' && <LearningObjectives key={page.id} uid={uid} course={course} node={page}
                  saved={saved} editable={editable} apply={change}/>}
                <ObjectiveMapping objectives={course.objectives} value={page.objectiveIds}
                  change={objectiveIds => changeNode({ ...page, objectiveIds })}/>
                {inspectorTab === 'objectives' && <StudioAssistant key={page.id} uid={uid} course={course} page={page}
                  saved={saved} fieldAction="mapping" apply={change}/>}
              </>
            )
          ) : (
            <p>Select an editable page or block in Design.</p>
          )}
        </div>
      </aside>}
    </div>
  </div>;
}


