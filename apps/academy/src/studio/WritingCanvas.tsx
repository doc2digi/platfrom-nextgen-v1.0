import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { TiptapParagraph, type ParagraphParts } from '../../../../packages/runtimes/learning/src/TiptapParagraph';
import { CardIcon, cardIcons } from '../../../../packages/runtimes/learning/src/IconTextBlock';
import { FlashcardEditor } from '../../../../packages/runtimes/learning/src/FlashcardBlock';
import { TableEditor } from '../../../../packages/runtimes/learning/src/TableBlock';
import { GripVertical, Plus, Copy, Trash2, Sparkles, Settings2, Ellipsis } from 'lucide-react';
import { BlockFields, newBlock, registry, safeUrl } from '../../../../packages/runtimes/learning/src/blockRegistry';
import { PageAppearance } from '../../../../packages/runtimes/learning/src/PageAppearance';
import { ContentPicker, type ActivitySetup } from './ContentPicker';
import { activityFields } from '../../../../packages/runtimes/simulation/src/genericActivityModel';
import { isLayoutBlock, type Block, type CourseNode } from '../../../../packages/domain/src/course/courseModel';
import { usePlacement, type Placement } from './placement';
import './writingCanvas.css';

const internal = new Set(['layout-row', 'layout-cell', 'tab-panel']);
const quickKinds = ['rich-text', 'heading', 'image', 'image-text', 'icon-text', 'table', 'flashcard', 'code', 'concept-check', 'button', 'callout', 'columns', 'learning-activity', 'interactive'];
const libraryKinds = Object.keys(registry).filter(kind => !internal.has(kind));
const textAliases: Record<string, string> = { 'rich-text': 'paragraph text', 'image-text': 'image text', 'icon-text': 'icon text' };
const inlineCards = new Set(['image-text', 'icon-text', 'flashcard']);
const label = (block: Block) => block.fields.title || registry[block.kind]?.label || block.kind;
const textField = (block: Block) => block.kind === 'heading' ? 'title' : block.kind === 'rich-text' ? 'body' : undefined;
type Insertion = Placement & { replaceId?: string };

export function WritingCanvas({ page, selected, select, change, openAI, openSettings, openObjectives, focusTitle = false, pages = [] }: {
  page: CourseNode; selected: string; select: (id: string) => void; change: (page: CourseNode) => void;
  openAI?: (id: string) => void; openSettings?: (id: string) => void; openObjectives?: () => void; focusTitle?: boolean; pages?: readonly CourseNode[];
}) {
  const blankInput = useRef<HTMLTextAreaElement>(null);
  const [showIntroduction, setShowIntroduction] = useState(!!page.description);
  const [picker, setPicker] = useState<Insertion>();
  const [slash, setSlash] = useState<{ target: Insertion; query: string; index: number }>();
  const [focusRequest, requestFocus] = useState<{ id: string; cursor?: number }>();
  const codeTabExit = useRef(false);
  const editors = useRef(new Map<string, HTMLInputElement | HTMLTextAreaElement>());
  const blocks = page.blocks;
  const byId = (id: string) => blocks.find(block => block.id === id);
  const children = (parentId: string) => blocks.filter(block => block.parentId === parentId);
  const save = (next: Block[]) => change({ ...page, blocks: next });
  const isStructural = (block: Block) => block.kind === 'layout-row' || block.kind === 'tabs' ||
    block.kind === 'columns' && children(block.id).some(item => item.kind === 'layout-cell');
  const after = (block: Block) => {
    const siblings = children(block.parentId);
    return { parentId: block.parentId, beforeId: siblings[siblings.indexOf(block) + 1]?.id };
  };
  useLayoutEffect(() => {
    if (!focusRequest) return;
    const editor = editors.current.get(focusRequest.id);
    if (editor) {
      editor.focus();
      const cursor = focusRequest.cursor ?? editor.value.length;
      editor.setSelectionRange(cursor, cursor);
    }
  }, [focusRequest]);
  function focus(block: Block, cursor?: number) {
    select(block.id);
    if (textField(block) || inlineCards.has(block.kind) || block.kind === 'table') {
      requestFocus({ id: block.id, cursor });
    }
  }
  function insertAt(list: Block[], block: Block, target: Placement) {
    const anchor = target.beforeId ? list.findIndex(item => item.id === target.beforeId) : -1;
    return anchor < 0 ? [...list, block] : [...list.slice(0, anchor), block, ...list.slice(anchor)];
  }
  function insert(kind: string, target: Insertion, setup?: ActivitySetup) {
    const block = newBlock(kind, target.parentId);
    if (kind === 'heading' || kind === 'rich-text' || kind === 'code' || kind === 'image-text' || kind === 'icon-text') block.fields.title = '';
    if (setup) {
      const defaults = activityFields(setup.type);
      block.fields = { ...defaults, title: setup.title || defaults.title, body: setup.goal || defaults.body };
    }
    const replacement = target.replaceId && byId(target.replaceId);
    const next = replacement ? blocks.map(item => item.id === replacement.id ? block : item) : insertAt(blocks, block, target);
    if (kind === 'columns' || kind === 'tabs') {
      next.push(...[1, 2].map(index => {
        const child = newBlock(kind === 'columns' ? 'layout-cell' : 'tab-panel', block.id);
        child.fields = kind === 'tabs' ? { title: 'Tab ' + index } : { width: '50' };
        return child;
      }));
    }
    save(next);
    setPicker(undefined);
    setSlash(undefined);
    focus(block, 0);
    if (kind === 'code') requestFocus({ id: block.id, cursor: 0 });
  }
  function changeBlock(next: Block) {
    save(blocks.map(item => item.id === next.id ? next : item));
  }
  function renderCode(block: Block) {
    return <div className="cv-document-code">
      <input aria-label="Code language" value={block.fields.language ?? 'Plain text'}
        onChange={event => changeBlock(update(block, 'language', event.target.value))}/>
      <textarea aria-label="Source code" title="Tab indents. Press Escape then Tab to leave." placeholder="Write or paste code" spellCheck={false}
        ref={element => { if (element) editors.current.set(block.id, element); else editors.current.delete(block.id); }}
        value={block.fields.body ?? ''} rows={Math.min(24, Math.max(3, (block.fields.body ?? '').split('\n').length))}
        onFocus={() => { if (selected !== block.id) select(block.id); }}
        onChange={event => changeBlock(update(block, 'body', event.target.value))}
        onBlur={() => { codeTabExit.current = false; }}
        onKeyDown={event => {
          if (event.key === 'Escape') { codeTabExit.current = true; return; }
          const allowFocusMove = codeTabExit.current;
          codeTabExit.current = false;
          if (allowFocusMove || event.key !== 'Tab' || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
          event.preventDefault();
          const { value, selectionStart, selectionEnd } = event.currentTarget;
          changeBlock(update(block, 'body', value.slice(0, selectionStart) + '  ' + value.slice(selectionEnd)));
          requestFocus({ id: block.id, cursor: selectionStart + 2 });
        }}/>
    </div>;
  }
  function renderImageText(block: Block) {
    const url = safeUrl(block.fields.url);
    return <div className="cv-image-text-row">
      <details className="cv-image-text-image">
        <summary aria-label={url ? 'Change image' : 'Add image'}>
          {url ? <img src={url} alt={block.fields.alt || ''}/> : <span>Add image</span>}
        </summary>
        <div className="cv-image-text-fields">
          <label>HTTPS image URL<input value={block.fields.url ?? ''}
            onChange={event => changeBlock(update(block, 'url', event.target.value))}/></label>
          <label>Alternative text<input value={block.fields.alt ?? ''}
            onChange={event => changeBlock(update(block, 'alt', event.target.value))}/></label>
        </div>
      </details>
      <div>
        <input className="cv-image-text-title" aria-label="Image row title" placeholder="Title"
          ref={element => { if (element) editors.current.set(block.id, element); else editors.current.delete(block.id); }}
          value={block.fields.title ?? ''} onFocus={() => select(block.id)}
          onChange={event => changeBlock(update(block, 'title', event.target.value))}/>
        <TiptapParagraph value={block.fields.body ?? ''}
          select={() => select(block.id)} change={value => changeBlock(update(block, 'body', value))}
          ariaLabel="Image row description" slashCommands={false}/>
      </div>
    </div>;
  }
  function renderIconText(block: Block) {
    const icon = Object.hasOwn(cardIcons, block.fields.icon) ? block.fields.icon : 'idea';
    return <div className="cv-icon-card">
      <div className="cv-icon-card-picker">
        <CardIcon name={icon}/>
        <select aria-label="Card icon" value={icon} onFocus={() => select(block.id)}
          onChange={event => changeBlock(update(block, 'icon', event.target.value))}>
          {Object.entries(cardIcons).map(([value, option]) => <option key={value} value={value}>{option.label}</option>)}
        </select>
      </div>
      <input className="cv-icon-card-input cv-icon-card-title" aria-label="Card heading" placeholder="Heading"
        ref={element => { if (element) editors.current.set(block.id, element); else editors.current.delete(block.id); }}
        value={block.fields.title ?? ''} onFocus={() => select(block.id)}
        onChange={event => changeBlock(update(block, 'title', event.target.value))}/>
      <input className="cv-icon-card-input" aria-label="Card subtitle" placeholder="Subtitle (optional)"
        value={block.fields.subtitle ?? ''} onFocus={() => select(block.id)}
        onChange={event => changeBlock(update(block, 'subtitle', event.target.value))}/>
      <div className={'cv-icon-card-body' + (block.fields.subtitle ? ' has-divider' : '')}>
        <TiptapParagraph value={block.fields.body ?? ''}
          select={() => select(block.id)} change={value => changeBlock(update(block, 'body', value))}
          ariaLabel="Card content" slashCommands={false}/>
      </div>
    </div>;
  }
  function update(block: Block, field: string, value: string) {
    return { ...block, updatedAt: Date.now(), fields: { ...block.fields, [field]: value } };
  }
  function descendants(root: Block) {
    const ids = new Set([root.id]);
    for (const parent of ids) for (const child of children(parent)) ids.add(child.id);
    return ids;
  }
  function remove(block: Block) {
    const ids = descendants(block);
    if (ids.size > 1 && !window.confirm('Delete this block and its contents?')) return;
    const parent = byId(block.parentId);
    save(blocks.filter(item => !ids.has(item.id)).map(item => parent?.kind === 'columns' && item.id === parent.id
      ? update(parent, 'columns', String(children(parent.id).length - 1)) : item));
    select('');
  }
  function duplicate(block: Block) {
    const ids = new Map([...descendants(block)].map(id => [id, crypto.randomUUID()]));
    const copies = blocks.filter(item => ids.has(item.id)).map(item => ({
      ...item, id: ids.get(item.id)!, parentId: ids.get(item.parentId) ?? item.parentId,
      createdAt: Date.now(), updatedAt: Date.now(),
    }));
    const root = copies.find(item => item.id === ids.get(block.id))!;
    save([...insertAt(blocks, root, after(block)), ...copies.filter(item => item.id !== root.id)]);
    focus(root);
  }
  const moving = usePlacement<Block>((source, target) => {
    const block = byId(source.id);
    if (!block) return;
    if (target.side && target.beforeId) {
      const neighbor = byId(target.beforeId);
      if (!neighbor) return;
      const row = newBlock('layout-row', target.parentId);
      const left = newBlock('layout-cell', row.id);
      const right = newBlock('layout-cell', row.id);
      const [first, second] = target.side === 'left' ? [block, neighbor] : [neighbor, block];
      const updatedAt = Date.now();
      save([
        ...blocks.filter(item => item.id !== block.id).map(item => item.id === neighbor.id ? row : item),
        left, right, { ...first, parentId: left.id, updatedAt }, { ...second, parentId: right.id, updatedAt },
      ]);
      select(block.id);
      return;
    }
    const previous = after(block);
    if (previous.parentId === target.parentId && previous.beforeId === target.beforeId) return;
    save(insertAt(blocks.filter(item => item.id !== block.id), { ...block, parentId: target.parentId, updatedAt: Date.now() }, target));
    select(block.id);
  }, (source, target) => {
    const block = byId(source.id);
    if (!block || target.beforeId === block.id || descendants(block).has(target.parentId)) return false;
    const parent = byId(target.parentId);
    const acceptsContent = target.parentId === page.id || !!parent && isLayoutBlock(parent.kind) && !isStructural(parent);
    if (target.side) {
      const neighbor = target.beforeId && byId(target.beforeId);
      return acceptsContent && !!neighbor && neighbor.parentId === target.parentId &&
        (block.kind === 'layout-row' || !internal.has(block.kind)) &&
        (neighbor.kind === 'layout-row' || !internal.has(neighbor.kind));
    }
    if (internal.has(block.kind) && block.kind !== 'layout-row') return block.parentId === target.parentId;
    return acceptsContent;
  });
  function convert(block: Block, kind: 'rich-text' | 'heading' | 'code') {
    const body = block.kind === 'heading' ? block.fields.title || '' : block.fields.body || '';
    if (kind === 'heading' && (body.includes('\n') || block.fields.title && block.fields.title !== body && block.kind !== 'heading')) return;
    const next = newBlock(kind, block.parentId);
    next.fields = kind === 'heading' ? { title: body } : { ...next.fields, title: block.kind === 'heading' ? '' : block.fields.title || '', body };
    const converted = { ...block, kind, fields: next.fields, updatedAt: Date.now() };
    changeBlock(converted);
    focus(converted);
    if (kind === 'code') requestFocus({ id: converted.id });
  }
  const slashOptions = slash ? (slash.query ? libraryKinds.filter(kind =>
    (kind + ' ' + registry[kind].label + ' ' + (textAliases[kind] ?? '')).toLowerCase().includes(slash.query.toLowerCase())) : quickKinds).slice(0, 8) : [];

  function handleKeys(event: KeyboardEvent<HTMLTextAreaElement> | globalThis.KeyboardEvent, block?: Block, richParts?: ParagraphParts | null) {
    if (('nativeEvent' in event ? event.nativeEvent : event).isComposing) return;
    if (slash) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setSlash(undefined); return;
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const delta = event.key === 'ArrowDown' ? 1 : -1;
        setSlash({ ...slash, index: Math.max(0, Math.min(slashOptions.length - 1, slash.index + delta)) });
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        const kind = slashOptions[slash.index];
        if (kind) insert(kind, slash.target);
        return;
      }
    }
    const editor = event.currentTarget;
    const parts = editor instanceof HTMLTextAreaElement ?
      { before: editor.value.slice(0, editor.selectionStart), after: editor.value.slice(editor.selectionEnd), atStart: editor.selectionEnd === 0 }
      : richParts;
    if (!parts) return;
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      const paragraph = newBlock('rich-text', block?.parentId ?? page.id);
      paragraph.fields.title = '';
      paragraph.fields.body = parts.after;
      const field = block && textField(block);
      const next = block && field ? blocks.map(item => item.id === block.id ?
        update(block, field, parts.before) : item) : blocks;
      save(insertAt(next, paragraph, block ? after(block) : { parentId: page.id }));
      focus(paragraph, 0);
    }
    if (event.key === 'Backspace' && block?.kind === 'rich-text' && parts.atStart) {
      const siblings = children(block.parentId);
      const previous = siblings[siblings.indexOf(block) - 1];
      if (previous?.kind === 'rich-text') {
        event.preventDefault();
        const before = previous.fields.body || '';
        save(blocks.filter(item => item.id !== block.id).map(item => item.id === previous.id ?
          update(previous, 'body', before + (block.fields.body || '')) : item));
        focus(previous, before.length);
      }
    }
  }
  function inputText(value: string, block?: Block) {
    const field = block && textField(block);
    if (value.startsWith('/') && !value.includes('\n') && (!block || field && !block.fields[field]?.trim())) {
      setSlash({ target: block ? { parentId: block.parentId, replaceId: block.id } : { parentId: page.id }, query: value.slice(1), index: 0 });
      return;
    }
    setSlash(undefined);
    if (block && field) save(blocks.map(item => item.id === block.id ? update(block, field, value) : item));
    else if (value) {
      const paragraph = newBlock('rich-text', page.id);
      paragraph.fields.title = '';
      // Preserve a lone marker until Tiptap sees the next character of the Markdown shortcut.
      paragraph.fields.body = /^[#>*+-]$/.test(value) ? '\\' + value : value;
      save([...blocks, paragraph]);
      focus(paragraph, value.length);
    }
  }
  function slashMenu(blockId?: string) {
    if (!slash || slash.target.replaceId !== blockId) return null;
    return <div className="cv-slash-menu" aria-label="Insert block options">
      {slashOptions.length ? slashOptions.map((kind, index) => <button key={kind} type="button" aria-pressed={index === slash.index}
        onMouseDown={event => event.preventDefault()} onClick={() => insert(kind, slash.target)}>{registry[kind].label}</button>)
        : <span>No matching blocks</span>}
      <button type="button" onMouseDown={event => event.preventDefault()} onClick={() => { setPicker(slash.target); setSlash(undefined); }}>Browse all blocks</button>
    </div>;
  }
  function renderText(block: Block, field: string) {
    const value = block.fields[field] || '';
    const command = slash?.target.replaceId === block.id ? '/' + slash.query : undefined;
    if (field === 'title') return <div className="cv-write-input"><textarea
      ref={element => { if (element) editors.current.set(block.id, element); else editors.current.delete(block.id); }}
      aria-label="Heading text" placeholder="Heading" rows={1} value={command ?? value}
      onFocus={() => { if (selected !== block.id) select(block.id); }}
      onChange={event => inputText(event.target.value, block)} onKeyDown={event => handleKeys(event, block)}/>
      {slashMenu(block.id)}</div>;
    return <div className="cv-write-input" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setSlash(undefined);
    }}>
      <TiptapParagraph value={command ?? value} focus={focusRequest?.id === block.id ? focusRequest : undefined}
        select={() => { if (selected !== block.id) select(block.id); }}
        change={next => inputText(next, block)} onKey={(event, parts) => handleKeys(event, block, parts)}/>
      {slashMenu(block.id)}
    </div>;
  }
  function renderBranch(parentId: string, depth = 0): React.ReactNode {
    if (depth > 20) return null;
    const parent = byId(parentId);
    const structural = !!parent && isStructural(parent);
    const columns = parent?.kind === 'layout-row' || parent?.kind === 'columns';
    return <div className={'cv-write-branch' + (columns ? ' cv-write-columns' : '')}>
      {children(parentId).map(block => {
        const definition = registry[block.kind];
        const field = textField(block);
        const canContain = isLayoutBlock(block.kind);
        const grip = moving.source(block);
        return <div className={'cv-write-item' + (selected === block.id ? ' is-selected' : '')} key={block.id}
          style={block.kind === 'layout-cell' ? { flexGrow: Number(block.fields.width) || 1 } : undefined}>
          {moving.slot({ parentId, beforeId: block.id }, 'Place before ' + label(block))}
          <div className={'cv-write-block' + (field ? ' cv-write-prose' : '')} id={'write-' + block.id}>
            {moving.slot({ parentId, beforeId: block.id, side: 'left' }, 'Place left of ' + label(block))}
            {moving.slot({ parentId, beforeId: block.id, side: 'right' }, 'Place right of ' + label(block))}
            <div className="cv-write-block-actions">
              {!structural && <button type="button" aria-label={'Add before ' + label(block)}
                onClick={() => setPicker({ parentId, beforeId: block.id })}><Plus size={15}/></button>}
              <button type="button" className="cv-write-grip" aria-label={'Drag ' + label(block)}
                title="Drag to move, or click to choose a destination" {...grip}><GripVertical size={15}/></button>
              <span>{definition?.label ?? block.kind}</span>
              {!field && !canContain && block.kind !== 'code' && block.kind !== 'table' && !inlineCards.has(block.kind) && <button type="button" aria-label={'Edit ' + label(block)} onClick={() => select(block.id)}>Edit</button>}
              <details className="cv-write-menu" onClick={event => {
                if (event.target instanceof Element && event.target.closest('button')) event.currentTarget.open = false;
              }}>
                <summary aria-label={'Actions for ' + label(block)}><Ellipsis size={17}/></summary>
                <div className="cv-write-menu-items">
                  {!structural && <button type="button" onClick={() => duplicate(block)}><Copy size={14}/> Duplicate</button>}
                  {openSettings && <button type="button" onClick={() => openSettings(block.id)}><Settings2 size={14}/> Settings</button>}
                  {openAI && !canContain && <button type="button" onClick={() => openAI(block.id)}><Sparkles size={14}/> Ask AI</button>}
                  {(field || block.kind === 'code') && (['rich-text', 'heading', 'code'] as const).filter(kind => kind !== block.kind &&
                    (kind !== 'heading' || (!block.fields.body?.includes('\n') && (!block.fields.title || block.fields.title === block.fields.body)))).map(kind =>
                      <button key={kind} type="button" onClick={() => convert(block, kind)}>Turn into {kind === 'rich-text' ? 'paragraph' : kind}</button>)}
                  {(!structural || children(parentId).length > 1) && <button type="button" onClick={() => remove(block)}><Trash2 size={14}/> Delete</button>}
                </div>
              </details>
            </div>
            {canContain ? <div className="cv-write-group">
              {Object.hasOwn(block.fields, 'title') && <input aria-label="Layout title" value={block.fields.title}
                onFocus={() => select(block.id)} onChange={event => save(blocks.map(item => item.id === block.id ? update(block, 'title', event.target.value) : item))}/>}
              {renderBranch(block.id, depth + 1)}
            </div> : field ? renderText(block, field) : block.kind === 'code' ? renderCode(block)
              : block.kind === 'image-text' ? renderImageText(block)
              : block.kind === 'icon-text' ? renderIconText(block)
              : block.kind === 'flashcard' ? <FlashcardEditor fields={block.fields} select={() => select(block.id)}
                promptRef={element => { if (element) editors.current.set(block.id, element); else editors.current.delete(block.id); }}
                change={fields => changeBlock({ ...block, fields, updatedAt: Date.now() })}/>
              : block.kind === 'table' ? <TableEditor value={block.fields.cells} select={() => select(block.id)}
                firstCellRef={element => { if (element) editors.current.set(block.id, element); else editors.current.delete(block.id); }}
                change={value => changeBlock(update(block, 'cells', value))}/>
              : selected === block.id ? <div className="cv-document-inline studio-form"><BlockFields block={block} change={changeBlock} pages={pages}/></div>
              : <div className="cv-write-rendered" onClick={() => select(block.id)}>
                {definition?.render(block, [], { editing: true }) || <span>{label(block)}</span>}
              </div>}
          </div>
        </div>;
      })}
      {moving.slot({ parentId }, 'Place at end')}
      {structural && parent && !moving.item && <button type="button" className="cv-write-add" onClick={() => {
        const kind = parent.kind === 'tabs' ? 'tab-panel' : 'layout-cell';
        const count = children(parent.id).length;
        const child = newBlock(kind, parent.id);
        child.fields = kind === 'tab-panel' ? { title: 'Tab ' + (count + 1) } : { width: '50' };
        const next = parent.kind === 'columns' ? blocks.map(item => item.id === parent.id ? update(parent, 'columns', String(count + 1)) : item) : blocks;
        save([...next, child]);
        select(child.id);
      }} disabled={parent.kind === 'columns' && children(parent.id).length >= 4}><Plus size={15}/> {parent.kind === 'tabs' ? 'Add tab' : 'Add column'}</button>}
      {!structural && !moving.item && parentId !== page.id && <button type="button" className="cv-write-add"
        onClick={() => setPicker({ parentId })}><Plus size={15}/> Add block</button>}
    </div>;
  }

  function outlineBranch(parentId: string, depth = 0): React.ReactNode {
    const items = children(parentId);
    if (!items.length || depth > 20) return null;
    return <ul>{items.map(block => <li key={block.id}><button type="button" aria-current={selected === block.id ? 'true' : undefined}
      onClick={() => { focus(block); document.getElementById('write-' + block.id)?.scrollIntoView?.({ block: 'nearest' }); }}>{label(block)}</button>
      {isLayoutBlock(block.kind) && outlineBranch(block.id, depth + 1)}</li>)}</ul>;
  }

  return <div className={'cv-writing-canvas' + (!blocks.length ? ' cv-writing-blank' : '')} onKeyDown={event => { if (event.key === 'Escape' && moving.item) moving.cancel(); }}>
    <header className="cv-write-page">
      <PageAppearance page={page} change={change}/>
      <input autoFocus={focusTitle && !blocks.length && !page.title} aria-label="Page title" onKeyDown={event => { if (event.key === 'Enter' && blankInput.current) { event.preventDefault(); blankInput.current.focus(); } }} value={page.title} placeholder="Untitled page" onChange={event => change({ ...page, title: event.target.value })}/>
      {!showIntroduction && !page.description && <button className="cv-write-intro-toggle" type="button" onClick={() => setShowIntroduction(true)}>Add introduction</button>}
      {(showIntroduction || !!page.description) && <textarea autoFocus={showIntroduction && !page.description}
        aria-label="Page introduction" placeholder="Add an introduction" rows={1} value={page.description}
        onChange={event => change({ ...page, description: event.target.value })}/>}
      {openObjectives && <button className="cv-write-intro-toggle" type="button" onClick={openObjectives}>Lesson objectives</button>}
    </header>
    {!!blocks.length && <details className="cv-write-outline"><summary>Page blocks</summary>{outlineBranch(page.id)}</details>}
    {moving.item && <div className="studio-placement-status" role="status">Choose a destination <button type="button" onClick={moving.cancel}>Cancel move</button></div>}
    {!!blocks.length && renderBranch(page.id)}
    {!moving.item && <div className="cv-write-empty">
      <button type="button" aria-label={blocks.length ? 'Add block' : 'Add first block'}
        aria-expanded={!!slash && !slash.target.replaceId} onClick={() => {
          blankInput.current?.focus();
          setSlash({ target: { parentId: page.id }, query: '', index: 0 });
        }}><Plus size={18}/></button>
      <div className="cv-write-input" onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setSlash(undefined);
      }}><textarea ref={blankInput} autoFocus={!blocks.length && (!focusTitle || !!page.title)} aria-label={blocks.length ? 'Continue writing' : 'Start writing'} placeholder={blocks.length ? 'Continue writing, or type / to add a block' : 'Start writing, or type / to add a block'}
        rows={1} value={slash && !slash.target.replaceId ? '/' + slash.query : ''} onChange={event => inputText(event.target.value)}
        onKeyDown={event => handleKeys(event)}/>{slashMenu()}</div>
    </div>}
    {picker && <ContentPicker kinds={libraryKinds} destination={picker.parentId === page.id ? page.title || 'current page' : byId(picker.parentId)?.fields.title || 'selected layout'}
      close={() => setPicker(undefined)} insert={(kind, setup) => insert(kind, picker, setup)}/>}
  </div>;
}
