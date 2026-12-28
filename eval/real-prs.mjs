// Usage: GH_TOKEN=... DECISIONMODELS_API_KEY=... CAP=240 node eval/real-prs.mjs out.json owner/repo#123 ...
// Checks merged pull requests of public projects against the docs as they were before the pull request.
import { writeFileSync } from 'node:fs';
import { makeGitHub } from '../lib/github.mjs';
import { parseDiff, parseNotes, checkDrift, makeClient } from '../lib/engine.mjs';
import { loadUnits, parseConfig, DEFAULT_DOCS } from '../lib/run.mjs';
const gh = makeGitHub({ token: process.env.GH_TOKEN }); const client = makeClient({ apiKey: process.env.DECISIONMODELS_API_KEY });
const [,, out, ...prs] = process.argv; const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const res = (await Promise.all(prs.map((x) => one(x).catch((e) => (console.log(x, 'FAILED', e.message), null))))).filter(Boolean);
async function one(x) {
  const [full, n] = x.split('#'), [owner, repo] = full.split('/'), o = { owner, repo };
  const pr = await gh.pull(o, n), diff = await gh.pullDiff(o, n);
  const base = (await gh.call(`/repos/${full}/compare/${pr.base.sha}...${pr.head.sha}`).catch(() => null))?.merge_base_commit?.sha || pr.base.sha;
  const docs = await loadUnits({ gh, o, ref: base, config: { ...parseConfig(''), docs: DEFAULT_DOCS }, maxPages: 500, reader: null });
  const body = (pr.body || '').replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*[-*]\s+\[[ xX]\].*$/gm, '').replace(/```[\s\S]*?```/g, '').replace(/https?:\/\/\S+/g, '');
  const changes = [...parseNotes(`${pr.title}\n\n${body}`).slice(0, 15), ...parseDiff(diff, { ignore: docs.isDoc })];
  const truth = parseDiff(diff, { ignore: (f) => !docs.isDoc(f) }).filter((c) => c.before).map((c) => ({ file: c.file, before: norm(c.before) }));
  const u0 = client.usage.requests; const r = await checkDrift({ units: docs.units, changes, client, parallel: 2, maxSentences: Number(process.env.CAP || 100) });
  const hit = (f) => truth.some((t) => t.file === f.path && (t.before.includes(norm(f.text).slice(0, 80)) || norm(f.text).includes(t.before.slice(0, 60))));
  return { pr: x, title: pr.title, pages: docs.pages, passages: docs.units.length, stats: r.stats, truth: truth.length, truthFound: truth.filter((t) => r.findings.some((f) => f.path === t.file && hit(f))).length, findings: r.findings.map((f) => ({ ok: hit(f), p: f.drift, s: f.status, at: `${f.path}:${f.line}`, text: f.text.slice(0, 170), why: (f.change?.text || '').slice(0, 200).replace(/\n/g, ' / ') })), changes: changes.map((c) => c.text.slice(0, 160)) };
}
writeFileSync(out, JSON.stringify(res, null, 1));
for (const r of res) { console.log(`\n## ${r.pr} ${r.title} | pages ${r.pages} passages ${r.passages} checked ${r.stats.checked} | truth ${r.truthFound}/${r.truth} | findings ${r.findings.length}, confirmed ${r.findings.filter((f) => f.ok).length}`); for (const f of r.findings.slice(0, 14)) console.log(f.ok ? ' +' : ' ?', f.p, f.s, f.at, '|', f.text, '<=', f.why); }
console.log(JSON.stringify(client.usage));
