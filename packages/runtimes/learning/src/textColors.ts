import { Mark } from '@tiptap/core';

export const textColors = {
  Gray: '#475569',
  Brown: '#78350f',
  Yellow: '#854d0e',
  Pink: '#9d174d',
  Red: '#b42318',
  Orange: '#9a3412',
  Green: '#166534',
  Blue: '#1d4ed8',
  Purple: '#6b21a8',
};
export const backgroundColors = {
  Gray: '#e2e8f0',
  Brown: '#efdfd0',
  Pink: '#fce7f3',
  Red: '#fee2e2',
  Orange: '#ffedd5',
  Green: '#dcfce7',
  Blue: '#dbeafe',
  Purple: '#f3e8ff',
  Yellow: '#fef3c7',
};

function colorMark(name: string, tag: string, attribute: string, palette: Record<string, string>) {
  const colors = Object.values(palette);
  const match = new RegExp(`^<${tag} ${attribute}="(${colors.join('|')})">([\\s\\S]*?)</${tag}>`);
  return Mark.create({
    name,
    addAttributes: () => ({ color: { default: null, rendered: false } }),
    parseHTML: () => [{
      tag: `${tag}[${attribute}]`,
      getAttrs: element => {
        const color = element.getAttribute(attribute);
        return color && colors.includes(color) ? { color } : false;
      },
    }],
    renderHTML: ({ mark }) => [tag, { [attribute]: mark.attrs.color }, 0],
    markdownTokenizer: {
      name,
      level: 'inline',
      start: source => source.indexOf(`<${tag} ${attribute}=`),
      tokenize: (source, _tokens, lexer) => {
        const token = match.exec(source);
        if (token) return { type: name, raw: token[0], color: token[1], tokens: lexer.inlineTokens(token[2]) };
      },
    },
    parseMarkdown: (token, helpers) => helpers.applyMark(name, helpers.parseInline(token.tokens ?? []), { color: token.color }),
    renderMarkdown: (node, helpers) => `<${tag} ${attribute}="${node.attrs?.color}">${helpers.renderChildren(node)}</${tag}>`,
  });
}

export const TextColor = colorMark('textColor', 'span', 'data-cv-color', textColors);
export const TextBackground = colorMark('textBackground', 'mark', 'data-cv-background', backgroundColors);
