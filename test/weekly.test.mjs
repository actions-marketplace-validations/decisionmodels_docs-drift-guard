import test from 'node:test'; import assert from 'node:assert/strict';
import { weekly, checkPullRequest, renderWeekly, renderComment, parseConfig, stateOf } from '../lib/run.mjs';
import { makeGitHub, GitHubError } from '../lib/github.mjs';
const o = { owner: 'a', repo: 'b' }, now = Date.parse('2026-12-28T06:00:00Z'), config = parseConfig(null);
const diffOf = (n) => `diff --git a/src/f${n}.js b/src/f${n}.js\n@@ -1 +1 @@\n-${n === 61 ? 'trialDays = 14' : `cacheSize = ${n}`}\n+${n === 61 ? 'trialDays = 7' : `cacheSize = ${n + 1}`}`;
const base = (n, extra) => ({ tree: async () => ({ files: [{ path: 'docs/a.md', size: 9 }] }), files: async () => [{ path: 'docs/a.md', text: 'Your trial lasts 14 days.' }], releases: async () => [],
  mergedSince: async () => Array.from({ length: n }, (_, i) => ({ number: i + 1, title: 'Internal work', body: '', html_url: `https://github.com/a/b/pull/${i + 1}` })), pullDiff: async (_, k) => diffOf(k), ...extra });
const client = { ask: async (s, q) => Object.fromEntries(Object.keys(q).map((k) => { if (q[k].criteria.contradicted === undefined) { const c = Object.entries(q[k].criteria).find(([, t]) => /trialDays/.test(t)); return [k, { choice: c[0], probabilities: { [c[0]]: 1 } }]; } const bad = /trialDays/.test(JSON.stringify(s)); return [k, { probabilities: { contradicted: bad ? 1 : 0, outdated: 0, ok: bad ? 0 : 1 } }]; })) };
const run = (gh) => weekly({ gh, o, branch: 'main', client, config, now });

test('weekly: every merged pull request is compared, also number 61', async () => {
  const r = await run(base(61)); assert.equal(r.prs, 61); assert.equal(stateOf(r), 'drift'); assert.equal(r.findings[0].source.name, '#61'); assert.deepEqual(r.missing, []); assert.match(renderWeekly(o, r), /with 61 merged pull requests/);
});
test('weekly: what GitHub does not return is named and never counts as clear', async () => {
  const r = await run(base(3, { pullDiff: async (_, k, missing) => { if (k === 2) throw new GitHubError('x', 404); if (k === 3) missing.push('src/huge.js', 'package-lock.json', 'docs/big.md'); return diffOf(k); } }));
  assert.equal(r.prs, 2); assert.equal(stateOf(r), 'partial'); const t = renderWeekly(o, r);
  assert.match(t, /with 2 merged pull requests/); assert.match(t, /not compared:\*\*\n- \\#2: GitHub answered with status 404\.\n- \\#3, src\/huge\.js: /); assert.doesNotMatch(t, /package-lock|big\.md/);
  await assert.rejects(run(base(1, { pullDiff: async () => { throw new GitHubError('x', 502); } }))); await assert.rejects(run(base(1, { releases: async () => { throw new GitHubError('x', 403); } })));
});
test('weekly: more changes than one check compares are counted', async () => {
  const lines = Array.from({ length: 10050 }, (_, i) => `@@ -${i} +${i} @@\n+cacheSize = ${i}`).join('\n');
  const r = await run(base(1, { pullDiff: async () => `diff --git a/src/a.js b/src/a.js\n${lines}` })); assert.equal(stateOf(r), 'partial'); assert.match(renderWeekly(o, r), /51 of 10051 changes/);
});
test('merged pull requests: all pages are read, the end of the list is reported', async () => {
  const at = '2026-12-27T00:00:00Z', api = (last) => makeGitHub({ fetchImpl: async (u) => { const p = Number(new URL(u).searchParams.get('page')); return new Response(JSON.stringify(Array.from({ length: p < last ? 100 : 7 }, (_, i) => ({ number: p * 100 + i, merged_at: at, updated_at: at })))); } });
  const few = await api(8).mergedSince(o, 'main', '2026-12-21'); assert.equal(few.length, 707); assert.equal(few.more, false);
  const most = await api(99).mergedSince(o, 'main', '2026-12-21'); assert.equal(most.length, 2000); assert.equal(most.more, true);
  const w = await run(base(1, { mergedSince: async () => Object.assign([{ number: 1, title: 'x', html_url: 'https://github.com/a/b/pull/1' }], { more: true }) })); assert.equal(stateOf(w), 'partial');
});
test('a very large pull request: files without returned changes make the check incomplete', async () => {
  const gh = makeGitHub({ fetchImpl: async (u, i) => { const p = new URL(u).pathname; if (p.endsWith('/files')) return new Response(JSON.stringify([{ filename: 'src/a.js', patch: '@@ -1 +1 @@\n-cacheSize = 1\n+cacheSize = 2', changes: 2 }, { filename: 'src/huge.js', changes: 90000 }, { filename: 'logo.png', changes: 0 }])); return /diff/.test(i.headers.accept) ? new Response('{}', { status: 406 }) : new Response(JSON.stringify({ title: 'Big', body: '', head: { sha: 's', repo: { full_name: 'a/b' } }, base: { repo: { full_name: 'a/b' } } })); } });
  Object.assign(gh, { tree: base(0).tree, files: base(0).files });
  const r = await checkPullRequest({ gh, o, number: 1, client, config }); assert.equal(stateOf(r), 'partial'); assert.match(renderComment(o, r), /only part could be checked[\s\S]*src\/huge\.js: GitHub does not return/);
});
