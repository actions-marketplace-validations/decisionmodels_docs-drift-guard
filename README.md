# Docs Drift Guard

A GitHub Action that finds documentation and help center passages a pull request makes outdated. It comments with the file, the line and the change that caused it.

> **Docs drift: 1 passage looks out of date**
>
> **docs/billing.md:12** · contradicted · 97 %
> > To see past payments, open Settings > Billing.
>
> Conflicts with src/nav.ts: `label: "Billing"` → `label: "Plan & invoices"`

[Try it in the browser](https://kb-drift.decisionmodels.io), no login needed.

## Setup

1. Create an API key at [decisionmodels.io](https://decisionmodels.io/login). Every account starts with 200 free requests. After that, 1 million input tokens cost EUR 0.036 net. One request checks up to three passages.
2. Save the key as the repository secret `DECISIONMODELS_API_KEY`.
3. Add `.github/workflows/docs-drift.yml`:

```yaml
name: Docs drift
on: pull_request
permissions:
  contents: read
  pull-requests: write
concurrency:
  group: docs-drift-${{ github.event.pull_request.number }}
  cancel-in-progress: true
jobs:
  docs-drift:
    runs-on: ubuntu-latest
    steps:
      - uses: decisionmodels/docs-drift-guard@v1
        with:
          api-key: ${{ secrets.DECISIONMODELS_API_KEY }}
```

`concurrency` stops the check of an older commit when you push again. Without it, two quick pushes can create two comments. No checkout step is needed. The Action reads the docs of the pull request through the GitHub API.

## Check a help center outside the repository

```yaml
        with:
          api-key: ${{ secrets.DECISIONMODELS_API_KEY }}
          docs-urls: |
            https://help.example.com/sitemap.xml
```

The pages must be public and readable without JavaScript. The Action respects `robots.txt`.

## Inputs

| Input | Default | Meaning |
| --- | --- | --- |
| `api-key` | required | Decision Models API key |
| `docs` | README.md and Markdown in `docs`, `doc`, `documentation`, `help`, `content` | Docs files as globs, one per line |
| `docs-urls` | | Public pages or `sitemap.xml` addresses, one per line |
| `ignore` | | Docs files to leave out |
| `threshold` | `0.6` | Report passages from this drift probability |
| `max-pages` | `100` | Largest number of docs pages |
| `comment` | `true` | Write a pull request comment when something is found |
| `fail-on-drift` | `false` | Fail the job when something is found |
| `github-token` | `github.token` | Token to read the repository and write the comment |
| `pull-request` | | Pull request number, for runs outside of `pull_request` events |

Outputs: `findings` is the number of outdated passages. `status` is `drift`, `clear`, `partial` (some pages or changes could not be read or were over the limit), `unread` (no page could be read), `no-docs`, `no-change` or `no-match` (no passage shares terms with the change). `complete` is `false` if some pages or changes could not be compared, also when there are findings. With `fail-on-drift: true` the job also fails on `unread`.

You can also keep `docs`, `docs-urls`, `ignore` and `threshold` in `.github/docs-drift.yml`. Inputs in the workflow take precedence. The Action stops with the line number if the file cannot be read.

```yaml
docs: ["docs/**/*.{md,mdx}", "README.md"]
docs-urls:
  - https://help.example.com/sitemap.xml
ignore:
  - docs/archive/**
threshold: 0.7
```

## How it works

1. The diff is split into single changes. Lock files, tests and docs files are left out. The title and description of the pull request are used too.
2. The docs are split into sentences, list items, table rows and code samples. If there are more than 240, the ones that share the most specific terms with the changes are checked.
3. The model [reax-1.5](https://decisionmodels.io/models) compares each passage with the most closely related changes and rates it as contradicted, outdated or ok.
4. For each match, a second question picks the change that caused it.

## Accuracy

Measured on 28 December 2026 with the default threshold of 0.6:

| Test | Result |
| --- | --- |
| Labelled set in [`eval/`](eval), 16 product changes, 129 passages in English and German, 39 of them outdated | 39 of 39 outdated passages found, 1 current passage flagged by mistake |
| Six merged pull requests that did not touch the docs ([vite#24579](https://github.com/vitejs/vite/pull/24579), [vitest#12398](https://github.com/vitest-dev/vitest/pull/12398), [eslint#21749](https://github.com/eslint/eslint/pull/21749), [fastify#7466](https://github.com/fastify/fastify/pull/7466), [undici#6367](https://github.com/nodejs/undici/pull/6367), [playwright#45020](https://github.com/microsoft/playwright/pull/45020)), 1,440 passages | 2 passages flagged |

We wrote the labelled set ourselves and its wording is clear. Expect lower numbers on your own docs. Run it with `npm run eval`, or check any public pull request with `node eval/real-prs.mjs`.

## Limits

- Results are probabilities. Please review them before you edit.
- Matches can be missed, for example when the docs use other words than the pull request. The comment says how many passages were checked.
- Pull requests from forks are skipped, because GitHub does not pass secrets to them.
- If your docs and your pull requests use different languages, large doc sets may miss matches.
- Screenshots are not checked.

## Privacy

Changed lines and related passages are sent to `api.decisionmodels.io`. The model runs in the EU inside a trusted execution environment. Prompts and answers are not logged by the gateway and not used for training. See the [data processing agreement](https://decisionmodels.io/legal/dpa).

## Prefer no key and no workflow file?

The [hosted GitHub App](https://kb-drift.decisionmodels.io/pricing) covers all repositories of an organisation for EUR 39 per month plus VAT, with up to 500 docs pages per repository and a weekly report.

## Development

```
npm test
DECISIONMODELS_API_KEY=... npm run eval
```

MIT licence. Made by [Decision Models](https://decisionmodels.io).
