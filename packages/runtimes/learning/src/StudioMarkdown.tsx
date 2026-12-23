import Markdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import { normalizeMarkdownTable } from './markdownTablePaste';
import remarkGfm from 'remark-gfm';
import { decodeEquation, renderEquation } from './inlineEquation';
import { backgroundColors, textColors } from './textColors';
import './textColors.css';
import './tableBlock.css';

type MarkdownNode = { type: string; value?: string; children?: MarkdownNode[] };

function keepFormattingMarkup() {
  return (tree: MarkdownNode) => {
    function visit(node: MarkdownNode) {
      if (node.type === 'html' && !/^<(?:span data-cv-color="#[0-9a-f]{6}"|kbd data-cv-equation="[\w.!~*'()%-]+"|mark data-cv-background="#[0-9a-f]{6}"|\/(?:span|mark|kbd)|\/?(?:strong|em|s|u|code))>$/.test(node.value ?? '')) {
        node.value = '';
      }
      node.children?.forEach(visit);
    }
    visit(tree);
  };
}

const colorSchema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), 'mark', 'u', 's'],
  attributes: {
    ...defaultSchema.attributes,
    span: [...(defaultSchema.attributes?.span ?? []), ['dataCvColor', ...Object.values(textColors)]],
    kbd: [['dataCvEquation', /^[\w.!~*'()%-]+$/]],
    mark: [['dataCvBackground', ...Object.values(backgroundColors)]],
  },
};

export function StudioMarkdown({ children }: { children: string }) {
  return <Markdown remarkPlugins={[remarkGfm, keepFormattingMarkup]} rehypePlugins={[rehypeRaw, [rehypeSanitize, colorSchema]]}
    components={{ table: ({ children }) => <div className="cv-table-scroll" tabIndex={0} role="region" aria-label="Lesson table">
      <table className="cv-simple-table">{children}</table>
    </div>, kbd: ({ node, children }) => {
      const encoded = node?.properties.dataCvEquation;
      const latex = typeof encoded === 'string' ? decodeEquation(encoded) : '';
      if (!latex) return <kbd>{children}</kbd>;
      try { return <span className="cv-inline-equation" dangerouslySetInnerHTML={{ __html: renderEquation(latex) }}/>; }
      catch { return <span>{latex}</span>; }
    } }}
    disallowedElements={['img']}>{normalizeMarkdownTable(children ?? '')}</Markdown>;
}
