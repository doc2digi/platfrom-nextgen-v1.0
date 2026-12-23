// Read-only deployment smoke check. A 200 response can still be the SPA fallback.
const origin = new URL(process.argv[2] || 'https://academy.cogverseai.com');
if (!['https:', 'http:'].includes(origin.protocol)) throw new Error('Expected an HTTP origin.');
let failed = false;
for (const helper of ['handler', 'iframe', 'handler.js', 'iframe.js', 'experiments.js']) {
  const url = new URL(`/__/auth/${helper}`, origin);
  try {
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15000) });
    const body = await response.text();
    const isHelper = /\/__\/auth\/|auth(?:Event|Domain|Type)|firebase|Unable to process request/i.test(body);
    const isApp = /<div\s+id=["']root["']|\/assets\/index-/i.test(body);
    const isScript = helper.endsWith('.js');
    const correctType = isScript
      ? /javascript/.test(response.headers.get('content-type') || '')
      : /text\/html/.test(response.headers.get('content-type') || '');
    if (response.status !== 200 || (!isScript && !isHelper) || !correctType || isApp) {
      throw new Error(`HTTP ${response.status}; ${isApp ? 'SPA HTML returned instead of Firebase helper' : 'Firebase helper content missing'}`);
    }
    console.log(`PASS ${url}`);
  } catch (error) {
    failed = true;
    console.error(`FAIL ${url}: ${error.message}`);
  }
}
if (failed) process.exitCode = 1;
