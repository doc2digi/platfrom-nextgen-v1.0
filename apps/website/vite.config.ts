import { defineConfig } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Site, pages } from './Site';
import path from 'node:path';
const entries = Object.keys(pages).map(page => page === 'index' ? 'index.html' : `${page}/index.html`);
export default defineConfig({
  plugins: [{name:'render-cogverse-pages',transformIndexHtml(html, context) {
    const folder = path.basename(path.dirname(context.filename));
    const page = (Object.hasOwn(pages,folder) ? folder : 'index') as keyof typeof pages;
    const meta = pages[page];
    return html.replace('<!-- page -->',renderToStaticMarkup(createElement(Site,{page})))
      .replace('<!-- metadata -->', `<title>${meta.title} | CogverseAI</title><meta name="description" content="${meta.description}"/><link rel="canonical" href="https://cogverseai.com/${page==='index'?'':page+'/'}"/><meta property="og:title" content="${meta.title} | CogverseAI"/><meta property="og:description" content="${meta.description}"/><meta property="og:type" content="website"/>`);
  }}],
  build:{rollupOptions:{input:entries}}
});
