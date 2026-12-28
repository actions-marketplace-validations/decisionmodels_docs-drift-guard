import test from 'node:test';
import assert from 'node:assert/strict';
import { isPrivate, get, robotsAllows, htmlToText } from '../lib/web.mjs';
import { globRe, parseConfig, renderComment, checkPullRequest } from '../lib/run.mjs';
import { splitDoc } from '../lib/engine.mjs';
test('private addresses are blocked', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '172.16.0.1', '192.168.1.1', '100.64.0.1', '::1', 'fe80::1', 'fd00::1', '::ffff:10.0.0.1', '64:ff9b::a00:1', '2002:7f00:1::']) assert.equal(isPrivate(ip), true, ip);
  for (const ip of ['1.1.1.1', '140.82.121.3', '2606:4700::1111']) assert.equal(isPrivate(ip), false, ip);
  for (const u of ['http://127.0.0.1/', 'http://[::1]/', 'http://localhost/', 'http://2130706433/', 'file:///etc/passwd', 'http://a:b@example.com/', 'http://example.com:22/']) await assert.rejects(get(u), undefined, u);
});
test('robots.txt rules', () => {
  const t = 'User-agent: *\nDisallow: /private\nAllow: /private/docs\nDisallow: /*.pdf$\n\nUser-agent: BadBot\nDisallow: /';
  assert.equal(robotsAllows(t, '/docs'), true); assert.equal(robotsAllows(t, '/private/x'), false); assert.equal(robotsAllows(t, '/private/docs/a'), true); assert.equal(robotsAllows(t, '/a.pdf'), false);
  assert.equal(robotsAllows('User-agent: DocsDriftGuard\nDisallow: /', '/x'), false); assert.equal(robotsAllows('User-agent: *\nDisallow:', '/x'), true);
});
test('html becomes readable passages', () => {
  const { title, text } = htmlToText('<html><head><title>Help &amp; Docs</title></head><body><nav>Menu entry</nav><main><h1>Export</h1><p>Open <b>Reports</b> and click Export. It takes a minute.</p><ul><li><p>First step here</p></li></ul><pre><code>acme  deploy\n--x</code></pre><script>bad()</script>' + '<p>Filler sentence number one.</p>'.repeat(12) + '</main></body></html>');
  assert.equal(title, 'Help & Docs'); const u = splitDoc(text);
  assert.equal(u[0].heading, 'Export'); assert.equal(u[0].text, 'Open Reports and click Export.'); assert.ok(u.some((x) => x.text === 'First step here')); assert.ok(u.some((x) => x.code)); assert.ok(!text.includes('bad()') && !text.includes('Menu entry'));
});
test('globs and config', () => {
  assert.ok(globRe('docs/**/*.{md,mdx}').test('docs/a.md')); assert.ok(globRe('docs/**/*.{md,mdx}').test('docs/x/y/a.mdx')); assert.ok(!globRe('docs/**/*.md').test('src/docs/a.md')); assert.ok(globRe('README.md').test('readme.md'));
  assert.deepEqual(parseConfig('# c\ndocs:\n  - "help/**"\n  - a.md # note\nthreshold: 0.7\ndocs-urls: [https://x.y/sitemap.xml]\n'), { docs: ['help/**', 'a.md'], docsUrls: ['https://x.y/sitemap.xml'], ignore: [], threshold: 0.7 });
});
const gh = (diff) => ({ pull: async () => ({ title: 'Shorter trial', body: '', head: { sha: 'abc', repo: { full_name: 'a/b' } }, base: { repo: { full_name: 'a/b' } } }), pullDiff: async () => diff, tree: async () => ({ files: [{ path: 'docs/a.md', size: 10 }, { path: 'src/a.ts', size: 1 }] }), files: async (o, r, p) => p.map((path) => ({ path, text: '# T\n\nTrial is 14 days @bob <img src=x>.' })) });
const client = { ask: async (s, q) => (q.r ? { r: { choice: Object.keys(q.r.criteria).at(-1), probabilities: {} } } : { p1: { probabilities: { contradicted: 0.9, outdated: 0.05, ok: 0.05 } } }) };
const cfg = parseConfig('');
test('pull request check renders a safe comment', async () => {
  const r = await checkPullRequest({ gh: gh('diff --git a/src/a.ts b/src/a.ts\n@@ -1 +1 @@\n-trialDays = 14\n+trialDays = 7'), o: { owner: 'a', repo: 'b' }, number: 1, client, config: cfg });
  const md = renderComment({ owner: 'a', repo: 'b' }, r);
  assert.match(md, /1 passage looks out of date/); assert.match(md, /docs\/a\.md:3/); assert.ok(!/@bob/.test(md) && !/<img/.test(md)); assert.match(md, /trialDays = 14 → trialDays = 7/);
});
test('documentation-only pull requests are not checked', async () => {
  const r = await checkPullRequest({ gh: gh('diff --git a/docs/a.md b/docs/a.md\n@@ -1 +1 @@\n-x 14\n+x 7'), o: { owner: 'a', repo: 'b' }, number: 1, client, config: cfg });
  assert.equal(r.onlyDocs, true); assert.equal(r.findings.length, 0);
});
test('GitHub reads are repeated after a broken answer, writes are not', async () => {
  const { makeGitHub } = await import('../lib/github.mjs');
  let n = 0; const f = async () => (++n === 1 ? new Response('{"a":') : new Response('{"a":1}'));
  assert.deepEqual(await makeGitHub({ fetchImpl: f }).call('/x'), { a: 1 });
  let m = 0; await assert.rejects(makeGitHub({ fetchImpl: async () => { m++; throw new TypeError('x'); } }).call('/x', { method: 'POST', body: {} })); assert.equal(m, 1);
});
test('public pages: every check sees the current page, an unchanged page is not sent again', async () => {
  const http = await import('node:http'); const { makeReader } = await import('../lib/web.mjs'); const { loadUnits, parseConfig } = await import('../lib/run.mjs');
  let days = 14, full = 0, same = 0; const srv = http.createServer((q, r) => {
    if (q.url === '/robots.txt') { r.statusCode = 404; return r.end(); }
    const etag = q.url === '/plain' ? undefined : `"v${days}"`; if (etag && q.headers['if-none-match'] === etag) { same++; r.statusCode = 304; return r.end(); }
    full++; r.setHeader('content-type', 'text/html'); if (etag) r.setHeader('etag', etag); r.end(`<title>Help</title><body><p>Your free trial lasts ${days} days.</p>`);
  }); await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const at = `http://127.0.0.1:${srv.address().port}`, m = new Map(), cache = { get: (k) => m.get(k), set: (k, v) => m.set(k, v) }, reader = makeReader({ allowPrivate: true });
  const load = async () => (await loadUnits({ gh: null, o: {}, ref: 'x', config: parseConfig(`docs-urls: [${at}/tagged, ${at}/plain]`), maxPages: 9, reader, cache })).units.map((u) => u.text);
  assert.deepEqual(await load(), Array(2).fill('Your free trial lasts 14 days.')); assert.deepEqual([full, same], [2, 0]);
  assert.deepEqual(await load(), Array(2).fill('Your free trial lasts 14 days.')); assert.deepEqual([full, same], [3, 1]);
  days = 7; assert.deepEqual(await load(), Array(2).fill('Your free trial lasts 7 days.')); srv.close();
});
