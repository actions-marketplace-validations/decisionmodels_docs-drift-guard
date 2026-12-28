import test from 'node:test'; import assert from 'node:assert/strict';
import { checkPullRequest, renderComment, renderWeekly, parseConfig, matcher, stateOf, APP_MARKER, MARKER } from '../lib/run.mjs';
const o = { owner: 'a', repo: 'b' };
const ghWith = (files, diff = 'diff --git a/src/t.js b/src/t.js\n@@ -1 +1 @@\n-trialDays = 14\n+trialDays = 7') => ({
  pull: async () => ({ title: 'Shorten trial period', body: '', head: { sha: 'abc', repo: { full_name: 'a/b' } }, base: { repo: { full_name: 'a/b' } } }),
  pullDiff: async () => diff, tree: async () => ({ files: Object.keys(files).map((path) => ({ path, size: 10 })) }), files: async (_, __, ps) => ps.map((p) => ({ path: p, text: files[p] })),
});
const ok = { ask: async (s, q) => Object.fromEntries(Object.keys(q).map((k) => [k, { probabilities: { contradicted: 0, outdated: 0, ok: 1 } }])) };
const never = { ask: () => { throw new Error('no model call expected'); } };
const reader = (bad) => ({ expand: async (u) => u, page: async (u) => { if (bad.includes(u)) throw new Error('The page could not be reached.'); return { title: 'Guide', text: 'Your trial lasts seven days.' }; } });
const run = (yml, extra) => checkPullRequest({ gh: ghWith({}), o, number: 1, client: ok, config: parseConfig(yml), ...extra });

test('unreadable docs are never reported as clear', async () => {
  const r = await run('docs-urls: https://h.example/a', { client: never, reader: reader(['https://h.example/a']) });
  assert.equal(stateOf(r), 'unread'); const c = renderComment(o, r);
  assert.match(c, /not checked/i); assert.match(c, /1 page could not be read/); assert.doesNotMatch(c, /clear|found no conflict/i);
  assert.match(renderWeekly(o, { ...r, prs: 2, since: '2026-12-21' }), /\*\*not checked\*\*/);
});
test('a broken sitemap is reported and does not stop the other pages', async () => {
  const rd = reader([]); rd.expand = async ([u]) => { if (u.endsWith('.xml')) throw new Error('The sitemap answered with status 500.'); return [u]; };
  const r = await run('docs-urls: [https://h.example/s.xml, https://h.example/a]', { reader: rd });
  assert.equal(r.pages, 1); assert.equal(stateOf(r), 'partial'); assert.match(renderComment(o, r), /only part of the docs[\s\S]*1 passage that could be checked[\s\S]*1 page could not be read/);
});
test('clear results name the number of compared passages', async () => {
  const r = await run('docs: docs/*.md', { gh: ghWith({ 'docs/a.md': 'Your trial lasts seven days.\n\nWe send an email after the trial.' }) });
  assert.equal(stateOf(r), 'clear'); assert.match(renderComment(o, r), /found in 2 passages\nThe check compared 2 related passages/);
});
test('no docs, over the limit, no related passage and docs-only have their own wording', async () => {
  assert.equal(stateOf(await run('docs: docs/*.md', { client: never })), 'no-docs');
  const many = Object.fromEntries([...'abc'].map((x) => [`docs/${x}.md`, 'Your trial lasts seven days.']));
  assert.equal(stateOf(await run('docs: docs/*.md', { gh: ghWith(many), maxPages: 2 })), 'partial');
  const text = Array.from({ length: 241 }, () => `Upload rules cover pictures and videos.`).join('\n\n');
  const r = await run('docs: docs/*.md', { client: never, gh: ghWith({ 'docs/a.md': text }) });
  assert.equal(stateOf(r), 'no-match'); assert.match(renderComment(o, r), /None of the 241 passages/);
  assert.equal(stateOf(await run('docs: docs/*.md', { client: never, gh: ghWith({ 'docs/a.md': text }, 'diff --git a/docs/a.md b/docs/a.md\n@@ -1 +1 @@\n-old text here\n+new text here') })), 'no-change');
});
test('page limits, large files and GitHub errors are counted, never hidden', async () => {
  const two = await run('docs-urls: [https://h.example/a, https://h.example/b, https://h.example/a]', { reader: reader([]), maxPages: 1 });
  assert.equal(stateOf(two), 'partial'); assert.equal(two.skipped, 1); assert.match(renderComment(o, two), /1 page was over the page limit/);
  const full = await run('docs: docs/*.md\ndocs-urls: https://h.example/a', { gh: ghWith({ 'docs/a.md': 'Your trial lasts seven days.' }), reader: reader([]), maxPages: 1 }); assert.equal(full.skipped, 1); assert.equal(stateOf(full), 'partial');
  const g = ghWith({ 'docs/a.md': 'Your trial lasts seven days.' }); g.tree = async () => ({ truncated: true, files: [{ path: 'docs/a.md', size: 10 }, { path: 'docs/big.md', size: 6e5 }] });
  const big = await run('docs: docs/*.md', { gh: g }); assert.equal(stateOf(big), 'partial'); assert.equal(big.failed.length, 2);
});
test('GraphQL answers with errors: docs are reported, settings stop, missing files are fine', async () => {
  const { makeGitHub } = await import('../lib/github.mjs');
  const api = (d) => makeGitHub({ fetchImpl: async () => new Response(JSON.stringify(d)) });
  const f = await api({ data: { repository: { f0: { text: 'x', isBinary: false }, f1: null, f2: null } }, errors: [{ message: 'timeout', path: ['repository', 'f1'] }] }).files(o, 'H', ['a.md', 'b.md', 'c.md']);
  assert.deepEqual(f.map((x) => x.path), ['a.md']); assert.deepEqual(f.failed, ['b.md']);
  await assert.rejects(api({ data: { repository: { f0: null } }, errors: [{ message: 'x', path: ['repository', 'f0'] }] }).file(o, 'H', 's.yml'), /could not be read/);
  await assert.rejects(api({ data: { repository: { f0: null } }, errors: [{ message: 'x' }] }).file(o, 'H', 's.yml'), /could not be read/);
  assert.equal(await api({ data: { repository: { f0: null } } }).file(o, 'H', 's.yml'), null);
});
test('settings: quotes, braces, comments and lists over several lines', () => {
  const m = (y) => matcher(parseConfig(y).docs);
  for (const y of ['docs: ["docs/**/*.{md,mdx}"]', "docs: ['docs/**/*.{md,mdx}', README.md] # both", 'docs: [docs/**/*.{md,mdx}]', 'docs:\n  - "docs/**/*.{md,mdx}"', 'docs:\n- docs/**/*.{md,mdx} # guide', 'docs: [\n  "docs/**/*.{md,mdx}",\n  "README.md"\n]', '---\ndocs: "docs/**/*.{md,mdx}"\r\n']) { assert.ok(m(y)('docs/guide.md') && m(y)('docs/x/guide.mdx'), y); assert.ok(!m(y)('src/a.js')); }
  assert.deepEqual(parseConfig('docs_urls: https://h.example/a#top\nignore: ["a, b.md", "#x.md"]\nthreshold: 0.7'), { docs: [], docsUrls: ['https://h.example/a#top'], ignore: ['a, b.md', '#x.md'], threshold: 0.7 });
  assert.deepEqual(parseConfig(null), { docs: [], docsUrls: [], ignore: [], threshold: undefined });
});
test('unreadable settings stop with the line instead of being ignored', () => {
  for (const [y, re] of [['docs: ["a.md"', /not closed/], ['docs: ["a.md]', /open quote/], ['doc: a.md', /unknown setting "doc" in line 1/], ['threshold: 60', /between 0 and 1/], ['docs: |\n  a.md', /as a list/], ['docs:\n  main: a.md', /line 2/], ['just text', /line 1/]]) assert.throws(() => parseConfig(y), re, y);
});
test('the hosted app and the Action keep separate comments', () => {
  assert.ok(!`${APP_MARKER}\n`.startsWith(MARKER)); const r = { findings: [], pages: 1, failed: [], skipped: 0, stats: { checked: 1, sentences: 1, dropped: 0 } };
  assert.ok(renderComment(o, r, APP_MARKER).startsWith(APP_MARKER)); assert.ok(renderComment(o, r).startsWith(MARKER));
});
