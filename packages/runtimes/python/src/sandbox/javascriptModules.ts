export type JavaScriptModules = Record<string, { source: string; module: boolean; imports: { start: number; end: number; file: string; dynamic: boolean }[] }>;

export function resolveLocalFile(from: string, reference: string, files: Record<string, string>): string {
  if (/^(?:[a-z]+:|\/\/|\/)/i.test(reference)) throw new Error(`Use a local file reference: ${reference}`);
  const parts = from.split('/').slice(0, -1);
  for (const part of reference.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { if (!parts.length) throw new Error('File reference leaves the workspace.'); parts.pop(); }
    else parts.push(part);
  }
  const name = parts.join('/');
  for (const candidate of [name, `${name}.js`, `${name}.mjs`, `${name}/index.js`]) if (Object.hasOwn(files, candidate)) return candidate;
  throw new Error(`File not found: ${reference} (from ${from})`);
}

export async function prepareJavaScriptModules(files: Record<string, string>): Promise<JavaScriptModules> {
  const { init, parse } = await import('es-module-lexer/js');
  await init;
  const modules: JavaScriptModules = Object.create(null);
  for (const [name, source] of Object.entries(files)) {
    if (name.endsWith('.json')) { JSON.parse(source); modules[name] = { source, module: true, imports: [] }; continue; }
    const [imports, , , module] = parse(source, name);
    modules[name] = { source, module, imports: imports.filter(item => item.d !== -2).map(item => {
      if (!item.n) throw new Error('Use a literal local path in import(), such as import("./helpers.js").');
      if (!item.n.startsWith('.')) throw new Error(`Use a relative import such as './helpers.js'. Package imports run in Node.js: ${item.n}`);
      return { start: item.s, end: item.e, file: resolveLocalFile(name, item.n, files), dynamic: item.d >= 0 };
    }) };
  }
  return modules;
}

// Runs inside the isolated worker/preview; blobs never execute in the app page.
export const moduleLoader = `const moduleURLs = new Map(), visiting = new Set();
function moduleURL(name) {
 if (moduleURLs.has(name)) return moduleURLs.get(name);
 if (visiting.has(name)) throw new Error('Circular imports are not supported in browser JavaScript. Use Node.js for circular modules.');
 const file = modules[name]; if (!file) throw new Error('File not found: '+name);
 visiting.add(name); let source = file.source;
 const replacements = file.imports.map(item => ({...item, url:moduleURL(item.file)})).sort((a,b)=>b.start-a.start);
 for (const item of replacements) source=source.slice(0,item.start)+(item.dynamic?JSON.stringify(item.url):item.url)+source.slice(item.end);
 const url = URL.createObjectURL(new Blob([source],{type:name.endsWith('.json')?'application/json':'text/javascript'}));
 visiting.delete(name); moduleURLs.set(name,url); return url;
}`;
