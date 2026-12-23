import { describe, expect, it } from 'vitest';
import { buildEmbedCode } from '../buildEmbedCode';

describe('buildEmbedCode', () => {
  it('builds a responsive iframe snippet', () => {
    const html = buildEmbedCode({
      embedUrl: 'https://studio.example.com/embed/abc',
      title: 'Security & Safety',
    });

    expect(html).toContain('allowfullscreen');
    expect(html).toContain('aspect-ratio:16 / 9');
    expect(html).toContain('Security &amp; Safety');
    expect(html).toContain('border-radius:0');
    expect(html).toContain('border:1px solid');
  });
});
