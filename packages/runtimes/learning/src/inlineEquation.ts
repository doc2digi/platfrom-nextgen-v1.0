import { InlineMath } from '@tiptap/extension-mathematics';
import katex from 'katex';

const options = { trust: false, maxExpand: 100, maxSize: 15 };
export const maxEquationLength = 500;
const equationMarkup = /^<kbd data-cv-equation="([\w.!~*'()%-]+)"><\/kbd>/;

export function decodeEquation(encoded: string) {
  try {
    const latex = decodeURIComponent(encoded);
    return latex.length <= maxEquationLength ? latex : '';
  } catch {
    return '';
  }
}

export function renderEquation(latex: string) {
  return katex.renderToString(latex, options);
}

export const InlineEquation = InlineMath.extend({
  addInputRules: () => [],
  markdownTokenizer: {
    name: 'inlineMath',
    level: 'inline',
    start: source => source.indexOf('<kbd data-cv-equation='),
    tokenize: source => {
      const match = equationMarkup.exec(source);
      const latex = match && decodeEquation(match[1]);
      if (match && latex) return { type: 'inlineMath', raw: match[0], latex };
    },
  },
  renderMarkdown: node => `<kbd data-cv-equation="${encodeURIComponent(node.attrs?.latex ?? '')}"></kbd>`,
}).configure({ katexOptions: options });
