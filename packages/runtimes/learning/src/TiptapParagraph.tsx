import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import { TableKit } from '@tiptap/extension-table';
import { Bold, Code, Heading1, Heading2, Heading3, Highlighter, Italic, Link2, List, ListOrdered, Palette, Pilcrow, Quote, RemoveFormatting, Sigma, Strikethrough, Underline } from 'lucide-react';
import { backgroundColors, textColors, TextBackground, TextColor } from './textColors';
import { InlineEquation, maxEquationLength, renderEquation } from './inlineEquation';
import { normalizeMarkdownTable } from './markdownTablePaste';

export type ParagraphParts = { before: string; after: string; atStart: boolean };

export function TiptapParagraph({ value, change, select, focus, onKey, ariaLabel = 'Block content', slashCommands = true }: {
  value: string; change: (value: string) => void; select: () => void;
  focus?: { cursor?: number }; onKey?: (event: KeyboardEvent, parts: ParagraphParts | null) => void;
  ariaLabel?: string; slashCommands?: boolean;
}) {
  const incoming = useRef(value);
  const toolbar = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ change, select, onKey });
  callbacks.current = { change, select, onKey };
  const [selectedText, setSelectedText] = useState(false);
  const [formatOpen, setFormatOpen] = useState(false);
  const [colorMenu, setColorMenu] = useState<'textColor' | 'textBackground'>();
  const [linkUrl, setLinkUrl] = useState<string | null>(null);
  const [linkError, setLinkError] = useState('');
  const [equation, setEquation] = useState<{ latex: string; pos?: number }>();
  const [equationError, setEquationError] = useState('');
  function openEquation(latex: string, pos?: number) {
    callbacks.current.select();
    setColorMenu(undefined);
    setLinkUrl(null);
    setFormatOpen(true);
    setEquationError('');
    setEquation({ latex, pos });
  }
  const editor = useEditor({
    shouldRerenderOnTransaction: true,
    extensions: [StarterKit.configure({ undoRedo: false, trailingNode: false, link: { openOnClick: false } }),
      TextColor, TextBackground, InlineEquation, TableKit.configure({
        table: { renderWrapper: true, HTMLAttributes: { class: 'cv-simple-table' } },
      }), Markdown],
    content: normalizeMarkdownTable(value),
    contentType: 'markdown',
    editorProps: {
      attributes: { class: 'cv-visual-paragraph', role: 'textbox', 'aria-label': ariaLabel,
        'aria-keyshortcuts': 'Alt+F10',
        'aria-multiline': 'true', 'data-placeholder': slashCommands ? 'Write or type / to insert' : 'Write a description' },
    },
    onFocus: () => callbacks.current.select(),
    onSelectionUpdate: ({ editor }) => setSelectedText(!editor.state.selection.empty),
    onUpdate: ({ editor }) => {
      const plain = editor.getText();
      const next = slashCommands && plain.startsWith('/') && !plain.includes('\n') ? plain : editor.getMarkdown();
      incoming.current = next;
      callbacks.current.change(next);
    },
  });
  useEffect(() => {
    if (!editor || incoming.current === value) return;
    incoming.current = value;
    editor.commands.setContent(normalizeMarkdownTable(value), { contentType: 'markdown', emitUpdate: false });
  }, [editor, value]);
  useEffect(() => {
    if (!editor || !focus) return;
    editor.commands.focus(focus.cursor === undefined ? 'end' : Math.min(focus.cursor + 1, editor.state.doc.content.size));
  }, [editor, focus]);
  useEffect(() => {
    if (!editor) return;
    editor.setOptions({
      editorProps: {
        ...editor.options.editorProps,
        handlePaste: (_view, event) => {
          const clipboard = event.clipboardData;
          const text = clipboard?.getData('text/plain');
          if (!text || clipboard?.files.length || editor.isActive('codeBlock') || /^https?:\/\/\S+$/i.test(text.trim())) return false;
          const parsed = editor.markdown?.parse(normalizeMarkdownTable(text));
          if (!parsed) return false;
          const formatted = parsed.content?.some(node => node.type !== 'paragraph' ||
            node.content?.some(inline => !!inline.marks?.length || inline.type !== 'text'));
          return !!formatted && editor.commands.insertContent(parsed);
        },
        handleKeyDown: (view, event) => {
          if (event.isComposing || !callbacks.current.onKey) return false;
          const { doc, selection } = view.state;
          const compound = editor.isActive('listItem') || editor.isActive('codeBlock') || editor.isActive('blockquote') || editor.isActive('table');
          if (compound && !value.startsWith('/') && (event.key === 'Enter' || event.key === 'Backspace')) return false;
          const markdown = editor.markdown;
          const parts = markdown && (event.key === 'Enter' || event.key === 'Backspace') ? {
            before: markdown.serialize(doc.cut(0, selection.from).toJSON()),
            after: markdown.serialize(doc.cut(selection.to).toJSON()),
            atStart: selection.empty && selection.from === 1,
          } : null;
          callbacks.current.onKey(event, parts);
          return event.defaultPrevented;
        },
      },
    });
  }, [editor, value]);
  const buttons = editor ? [
    ['Bold', Bold, editor.isActive('bold'), () => editor.chain().focus().toggleBold().run()],
    ['Italic', Italic, editor.isActive('italic'), () => editor.chain().focus().toggleItalic().run()],
    ['Underline', Underline, editor.isActive('underline'), () => editor.chain().focus().toggleUnderline().run()],
    ['Strikethrough', Strikethrough, editor.isActive('strike'), () => editor.chain().focus().toggleStrike().run()],
    ['Inline code', Code, editor.isActive('code'), () => editor.chain().focus().toggleCode().run()],
    ['Link', Link2, editor.isActive('link'), () => {
      setFormatOpen(true);
      setLinkError('');
      setEquation(undefined);
      setColorMenu(undefined);
      setLinkUrl(editor.getAttributes('link').href ?? '');
    }],
    ['Paragraph', Pilcrow, editor.isActive('paragraph') && !editor.isActive('blockquote') && !editor.isActive('listItem'),
      () => editor.chain().focus().clearNodes().run()],
    ['Heading 1', Heading1, editor.isActive('heading', { level: 1 }),
      () => editor.chain().focus().toggleHeading({ level: 1 }).run()],
    ['Heading 2', Heading2, editor.isActive('heading', { level: 2 }),
      () => editor.chain().focus().toggleHeading({ level: 2 }).run()],
    ['Heading 3', Heading3, editor.isActive('heading', { level: 3 }),
      () => editor.chain().focus().toggleHeading({ level: 3 }).run()],
    ['Bulleted list', List, editor.isActive('bulletList'), () => editor.chain().focus().toggleBulletList().run()],
    ['Numbered list', ListOrdered, editor.isActive('orderedList'), () => editor.chain().focus().toggleOrderedList().run()],
    ['Quote', Quote, editor.isActive('blockquote'), () => editor.chain().focus().toggleBlockquote().run()],
  ] as const : [];
  const expanded = formatOpen || selectedText;
  const from = editor?.state.selection.from;
  const to = editor?.state.selection.to;
  useLayoutEffect(() => {
    const popover = toolbar.current;
    if (!editor || !popover || !expanded || from === undefined || to === undefined) return;
    const position = () => {
      if (editor.isDestroyed) return;
      const start = editor.view.coordsAtPos(from);
      const end = editor.view.coordsAtPos(to, -1);
      const { width, height } = popover.getBoundingClientRect();
      const left = Math.abs(start.top - end.top) < 6 ? (start.left + end.right - width) / 2 : start.left;
      const above = start.top - height - 8;
      const top = above >= 8 ? above : end.bottom + 8;
      popover.style.left = Math.max(8, Math.min(left, window.innerWidth - width - 8)) + 'px';
      popover.style.top = Math.max(8, Math.min(top, window.innerHeight - height - 8)) + 'px';
    };
    position();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(position);
    observer?.observe(popover);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [editor, expanded, from, to]);
  return <div onKeyDown={event => {
    if (event.altKey && event.key === 'F10' && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      event.preventDefault();
      setFormatOpen(true);
      requestAnimationFrame(() => toolbar.current?.querySelector('button')?.focus());
    }
    if (event.key === 'Escape' && expanded) {
      setSelectedText(false);
      setFormatOpen(false);
      setColorMenu(undefined);
      setLinkUrl(null);
      setEquation(undefined);
      if (event.target instanceof Element && toolbar.current?.contains(event.target)) editor?.commands.focus();
    }
  }} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setSelectedText(false);
      setFormatOpen(false);
      setColorMenu(undefined);
      setLinkUrl(null);
      setEquation(undefined);
    }
  }}>
    {editor && expanded && <div className="cv-write-format-bar">
      <div ref={toolbar} className="cv-write-format-panel is-floating">
        <div className="cv-write-format" role="group" aria-label="Text formatting">
          {buttons.map(([label, Icon, pressed, run]) => <button key={label} type="button" aria-label={label} title={label}
            aria-pressed={pressed}
            disabled={label === 'Link' && !pressed && !selectedText}
            onMouseDown={event => event.preventDefault()} onClick={run}><Icon size={15}/></button>)}
          {([
            ['textColor', 'Text color', Palette],
            ['textBackground', 'Background color', Highlighter],
          ] as const).map(([kind, label, Icon]) => <button key={kind} type="button" aria-label={label} title={label}
            aria-expanded={colorMenu === kind} onMouseDown={event => event.preventDefault()} onClick={() => {
              setColorMenu(colorMenu === kind ? undefined : kind);
              setLinkUrl(null);
              setEquation(undefined);
            }}><Icon size={15}/></button>)}
          <button type="button" aria-label="Inline equation" title="Inline equation" aria-expanded={!!equation}
            onMouseDown={event => event.preventDefault()} onClick={() => {
              if (!editor) return;
              const { from, to, empty, $from } = editor.state.selection;
              const node = editor.state.doc.nodeAt(from);
              const previous = empty ? $from.nodeBefore : null;
              if (node?.type.name === 'inlineMath') openEquation(node.attrs.latex, from);
              else if (previous?.type.name === 'inlineMath') openEquation(previous.attrs.latex, from - previous.nodeSize);
              else openEquation(editor.state.doc.textBetween(from, to, ' '));
            }}><Sigma size={15}/></button>
          <button type="button" aria-label="Clear text formatting" title="Clear text formatting"
            onMouseDown={event => event.preventDefault()}
            onClick={() => editor?.chain().focus().unsetAllMarks().run()}><RemoveFormatting size={15}/></button>
        </div>
        {expanded && colorMenu && editor && <div className="cv-write-format cv-write-color-palette" role="group"
          aria-label={colorMenu === 'textColor' ? 'Text color options' : 'Background color options'}>
          {[['Default', null] as const, ...Object.entries(colorMenu === 'textColor' ? textColors : backgroundColors)].map(([label, color]) =>
            <button key={label} type="button" aria-pressed={(editor.getAttributes(colorMenu).color ?? null) === color}
              onMouseDown={event => event.preventDefault()} onClick={() => {
                const chain = editor.chain().focus();
                if (color) chain.setMark(colorMenu, { color }).run();
                else chain.unsetMark(colorMenu).run();
                setColorMenu(undefined);
              }}>{color && <span aria-hidden="true" style={{ backgroundColor: color }}/>} {label}</button>)}
        </div>}
        {linkUrl !== null && editor && <form className="cv-write-link-form" onSubmit={event => {
          event.preventDefault();
          const url = linkUrl.trim();
          if (!/^(https?:\/\/|mailto:|\/(?![\\/])|#)\S+$/i.test(url) ||
            !editor.chain().extendMarkRange('link').setLink({ href: url }).run()) {
            setLinkError('Enter a web address, email link, or page path.');
            return;
          }
          editor.commands.focus();
          setLinkUrl(null);
        }}>
          <input aria-label="Link address" placeholder="https://example.com" value={linkUrl} autoFocus
            onChange={event => { setLinkUrl(event.target.value); setLinkError(''); }}
            onKeyDown={event => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                editor.commands.focus();
                setLinkUrl(null);
              }
            }}/>
          <button type="submit">Apply link</button>
          {editor.isActive('link') && <button type="button" onClick={() => {
            editor.chain().focus().extendMarkRange('link').unsetLink().run();
            setLinkUrl(null);
          }}>Remove link</button>}
          {linkError && <span role="alert">{linkError}</span>}
        </form>}
        {equation && editor && <form className="cv-write-link-form" aria-label="Inline equation" onSubmit={event => {
          event.preventDefault();
          const latex = equation.latex.trim();
          if (!latex) { setEquationError('Enter a LaTeX expression.'); return; }
          if (latex.length > maxEquationLength) { setEquationError('Use up to 500 characters.'); return; }
          try { renderEquation(latex); }
          catch { setEquationError('Check the LaTeX expression.'); return; }
          const chain = editor.chain().focus();
          if (equation.pos === undefined) chain.insertContent({ type: 'inlineMath', attrs: { latex } }).run();
          else chain.updateInlineMath({ latex, pos: equation.pos }).run();
          setEquation(undefined);
        }}>
          <input aria-label="LaTeX expression" placeholder="e.g. x^2" autoFocus maxLength={maxEquationLength} value={equation.latex}
            onChange={event => { setEquation({ ...equation, latex: event.target.value }); setEquationError(''); }}/>
          <button type="submit">{equation.pos === undefined ? 'Insert equation' : 'Update equation'}</button>
          {equation.pos !== undefined && <button type="button" onClick={() => {
            editor.chain().focus().deleteInlineMath({ pos: equation.pos }).run();
            setEquation(undefined);
          }}>Remove equation</button>}
          {equationError && <span role="alert">{equationError}</span>}
        </form>}
      </div>
    </div>}
    <EditorContent editor={editor}/>
  </div>;
}
