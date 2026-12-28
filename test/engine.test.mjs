import test from 'node:test';
import assert from 'node:assert/strict';
import { parseChange, parseDiff, splitDoc, checkDrift, rank, makeClient } from '../lib/engine.mjs';
test('diff is split into change groups, lock files and tests are skipped', () => {
  const d = `diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1,2 +1,2 @@ limits\n-max: 5\n+max: 9\n ctx\n-label: "Billing"\n+label: "Plan"\ndiff --git a/package-lock.json b/package-lock.json\n--- a/package-lock.json\n+++ b/package-lock.json\n@@ -1 +1 @@\n-"v": 1\n+"v": 2\ndiff --git a/a.test.ts b/a.test.ts\n@@ -1 +1 @@\n-x1\n+x2`;
  const c = parseDiff(d);
  assert.equal(c.length, 2); assert.equal(c[0].before, 'max: 5'); assert.equal(c[1].after, 'label: "Plan"'); assert.equal(c[1].file, 'a.ts');
});
test('a removed SQL comment is not mistaken for a file header', () => {
  const c = parseDiff('diff --git a/q.sql b/q.sql\n--- a/q.sql\n+++ b/q.sql\n@@ -1 +1 @@\n--- old limit 10\n+limit 20');
  assert.equal(c.length, 1); assert.equal(c[0].before, '-- old limit 10'); assert.equal(c[0].file, 'q.sql');
});
test('release notes keep headings and wrapped bullets', () => {
  const c = parseChange('## 2.0\n- First thing\n  continues here\n- Second thing\n\nPlain sentence.\nOther sentence.');
  assert.deepEqual(c.map((x) => x.quote), ['First thing continues here', 'Second thing', 'Plain sentence.', 'Other sentence.']);
  assert.match(c[0].text, /^2\.0: /);
});
test('docs are split with line numbers, front matter and code', () => {
  const u = splitDoc('---\ntitle: "Hello"\n---\n# Head\n\nFirst sentence here. Second **sentence** here.\n\n```bash\nacme deploy --env x\n```\n| A col | B col |\n|---|---|\n- item [link](http://x) text');
  assert.equal(u[0].title, 'Hello'); assert.equal(u[0].line, 6); assert.equal(u[1].text, 'Second sentence here.');
  assert.ok(u.some((x) => x.code && x.text === 'acme deploy --env x' && x.line === 9));
  assert.ok(u.some((x) => x.text === 'item link text' && x.line === 13));
});
test('rank keeps matching passages when there are too many', async () => {
  const units = Array.from({ length: 50 }, (_, i) => ({ text: i === 33 ? 'Open the billing page' : `Nothing about ${i} apples`, heading: '', path: 'x' }));
  const r = await rank(units, [{ text: 'Billing page renamed' }], 5);
  assert.equal(r.picked.length, 1); assert.equal(r.picked[0].i, 33);
});
test('client retries 503 and reports 401', async () => {
  let n = 0;
  const f = async () => (++n < 2 ? new Response('{}', { status: 503 }) : new Response(JSON.stringify({ answers: { p1: {} }, usage: { input_tokens: 5 } }), { status: 200 }));
  const c = makeClient({ apiKey: 'x', fetchImpl: f }); assert.deepEqual(await c.ask({}, {}), { p1: {} }); assert.equal(c.usage.requests, 1);
  const c2 = makeClient({ apiKey: 'x', fetchImpl: async () => new Response('{"error":{"code":"invalid_api_key","message":"no"}}', { status: 401 }) });
  await assert.rejects(c2.ask({}, {}), (e) => e.status === 401 && e.code === 'invalid_api_key');
});
test('checkDrift returns findings with their reason', async () => {
  const client = { ask: async (s, q) => Object.fromEntries(Object.entries(q).map(([k, v]) => {
    if (k === 'r') return [k, { choice: 'change_2', probabilities: { change_2: 0.9 } }];
    const bad = v.instructions.includes('14 days'); return [k, { choice: 'x', probabilities: bad ? { contradicted: 0.8, outdated: 0.1, ok: 0.1 } : { contradicted: 0.01, outdated: 0.02, ok: 0.97 } }];
  })) };
  const r = await checkDrift({ units: splitDoc('Trial is 14 days.\n\nAll good here.', 'a.md'), changes: parseChange('- Other thing\n- Trial is 7 days'), client });
  assert.equal(r.findings.length, 1); assert.equal(r.findings[0].status, 'contradicted'); assert.equal(r.findings[0].change.text, 'Trial is 7 days'); assert.equal(r.findings[0].drift, 0.9);
});
test('sentences keep their list item, tables their header as context', () => {
  const u = splitDoc('# O\n\nOptions:\n\n- **pipelining** Number of requests. Has no effect with HTTP/2.\n\n| Plan | Price |\n|---|---|\n| Team | 10 USD |');
  const s = u.find((x) => x.text.startsWith('Has no effect')); assert.match(s.context, /^Options: pipelining Number of requests/);
  assert.equal(u.find((x) => x.text.startsWith('Team')).context, 'Table columns: Plan · Price');
  assert.equal(splitDoc('One single sentence here.')[0].context, undefined);
});
