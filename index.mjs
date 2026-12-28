import { readFileSync, appendFileSync } from 'node:fs';
import { makeClient, ApiError } from './lib/engine.mjs';
import { makeGitHub } from './lib/github.mjs';
import { makeReader } from './lib/web.mjs';
import { checkPullRequest, parseConfig, renderComment, stateOf, gaps, TITLES, MARKER } from './lib/run.mjs';

const input = (n) => (process.env[`INPUT_${n.toUpperCase()}`] || '').trim();
const list = (n) => input(n).split(/\n/).map((s) => s.trim()).filter(Boolean);
const say = (cmd, m) => console.log(`::${cmd}::${String(m).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')}`);
const output = (k, v) => process.env.GITHUB_OUTPUT && appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);

async function main() {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const number = Number(input('pull-request')) || event.pull_request?.number;
  if (!number) return say('notice', 'Docs Drift Guard runs on pull_request events. Nothing to check here.');
  const apiKey = input('api-key');
  if (!apiKey) {
    if (event.pull_request?.head?.repo?.fork) return say('notice', 'Docs Drift Guard skipped: GitHub does not pass secrets to pull requests from forks.');
    throw new Error('Input "api-key" is empty. Create a key at https://decisionmodels.io/login and save it as the repository secret DECISIONMODELS_API_KEY.');
  }
  say('add-mask', apiKey);
  const [owner, repo] = process.env.GITHUB_REPOSITORY.split('/'); const o = { owner, repo };
  const gh = makeGitHub({ token: input('github-token'), api: process.env.GITHUB_API_URL });
  const file = parseConfig(await gh.file(o, event.pull_request?.base?.sha || 'HEAD', '.github/docs-drift.yml')); // a missing file is null, everything else is a real error
  const t = Number(input('threshold'));
  const config = { docs: list('docs').length ? list('docs') : file.docs, docsUrls: list('docs-urls').length ? list('docs-urls') : file.docsUrls, ignore: [...file.ignore, ...list('ignore')], threshold: t > 0 && t < 1 ? t : file.threshold };
  const client = makeClient({ apiKey });
  const r = await checkPullRequest({ gh, o, number, client, config, maxPages: Number(input('max-pages')) || 100, reader: makeReader({ allowPrivate: true }) });
  const body = renderComment(o, r), state = stateOf(r);
  for (const f of r.findings) if (f.line) console.log(`::warning file=${f.path.replace(/[,:%\r\n]/g, '')},line=${f.line},title=Docs drift ${Math.round(f.drift * 100)}%25::${f.text.replace(/%/g, '%25')}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, body + '\n');
  output('findings', r.findings.length); output('status', state); output('complete', !gaps(r) && !['unread', 'no-docs'].includes(state));
  console.log(`${r.findings.length} findings, ${r.stats.checked} passages checked on ${r.pages} pages, ${client.usage.inputTokens} input tokens.`);
  if (gaps(r) || state === 'no-docs') say('warning', `Docs drift: ${TITLES[state](r)}.${[...r.failed.map((f) => [f.url, f.why]), ...r.missing.map((m) => [m.name, m.why])].slice(0, 5).map(([a, b]) => ` ${a}: ${b}`).join('')}${state === 'no-docs' ? ' Set the input "docs" or "docs-urls".' : ''}`);
  const latest = input('comment') !== 'false' ? (await gh.pull(o, number)).head.sha : r.sha; // a newer push has its own run
  if (input('comment') !== 'false' && latest !== r.sha) console.log('The pull request has newer commits. Their run writes the comment.');
  else if (input('comment') !== 'false') await gh.upsertComment(o, number, MARKER, body, !r.findings.length).catch((e) => say('warning', `Comment not written: ${e.message}. The workflow needs "pull-requests: write".`));
  if (input('fail-on-drift') === 'true' && r.findings.length) { say('error', `${r.findings.length} documentation passages look out of date.`); process.exitCode = 1; }
  if (input('fail-on-drift') === 'true' && state === 'unread') { say('error', 'The documentation could not be read, so this pull request was not checked.'); process.exitCode = 1; }
}
main().catch((e) => {
  const hint = e instanceof ApiError && e.status === 402 ? ' Top up at https://decisionmodels.io/dashboard#billing.' : e instanceof ApiError && e.status === 401 ? ' Check the secret DECISIONMODELS_API_KEY.' : '';
  say('error', `Docs Drift Guard: ${e.message}${hint}`); process.exitCode = 1;
});
