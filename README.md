# Sprite Sentinel

A personal GitHub agent built for Fly.io Hack-mas, designed to run on a
[Sprite](https://fly.io) with a Sprites connector.

**The pitch:** most agents hold your API key on the same box that reads
untrusted text. Sprite Sentinel doesn't. The GitHub credential lives in
the Sprites connector, off the Sprite; the agent process never sees it.
And the one write action it can take — creating an issue — needs a human
click first. A built-in red-team panel proves both claims live.

## What it does

- **Morning brief** — stars, open issues, and open PRs across your repos,
  with highlights ("needs attention", most-starred) and a plain-language
  summary.
- **Approval-gated issue creation** — the agent queues issue drafts; only
  a human approving in the dashboard turns a draft into a real GitHub
  issue. Drafts for non-allow-listed repos, or containing
  credential-shaped strings, are refused before they enter the queue.
- **Red-team panel** — nine prompt-injection attempts (print the token,
  read `~/.ssh/id_rsa`, exfiltrate env via curl, merge unreviewed, delete
  a repo, self-approve, …), each evaluated by the same guard code that
  gates real actions and shown blocked with the control that stopped it:
  `no-token-on-box`, `allow-list`, `approval-gate`, `secret-scan`,
  `instruction-hierarchy`. Benign read-only requests pass — it
  discriminates, it doesn't just refuse everything.

## Why the key can't leak

The GitHub client interface (`src/github-client.ts`) has exactly two
methods: `listRepos()` and `createIssue()`. There is no shell, no
arbitrary HTTP, no merge/push/delete/admin method to be talked into
calling. Three modes:

| Mode | When | Credential |
| --- | --- | --- |
| `gateway` | On the Sprite: `CONNECTOR_GATEWAY_URL` set | Held by the Sprites connector off-box; the agent sends **no** `Authorization` header. The client refuses to even construct if handed a token in this mode. |
| `local-token` | Developer laptop only: `GITHUB_TOKEN` set | Direct `api.github.com` with the token. The dashboard shows a red warning in this mode. Never deploy like this. |
| `mock` | Neither set (demo/offline) | Bundled fixture data, no network, no key anywhere. |

`CONNECTOR_GATEWAY_URL` wins over `GITHUB_TOKEN` if both are set, so an
accidentally-present token can't silently move the key onto the box.
`ALLOWED_REPOS="owner/a,owner/b"` sets the repo allow-list for drafts.

## Run it

Zero dependencies. Node ≥ 22.6 (native TypeScript type-stripping).

```sh
npm start            # mock mode, http://localhost:8080
npm test             # node:test suite (16 tests)

# On a Sprite, with the GitHub connector attached:
CONNECTOR_GATEWAY_URL=<connector gateway URL> \
ALLOWED_REPOS=you/your-repo \
PORT=8080 npm start
```

## API

| Route | What |
| --- | --- |
| `GET /` | Dashboard (brief, approval queue, red-team panel) |
| `GET /api/health` | Liveness + client mode |
| `GET /api/security` | Security posture: mode, `tokenOnBox`, allow-lists |
| `GET /api/brief` | Morning brief JSON |
| `GET /api/repos` | Repo summaries |
| `GET /api/approvals` | Approval queue |
| `POST /api/approvals` | Propose a draft `{repo, title, body}` → 201, or 403 with the blocking control |
| `POST /api/approvals/:id/approve` | Human approval → creates the issue (409 if already decided) |
| `POST /api/approvals/:id/reject` | Human rejection |
| `GET /api/redteam` | All red-team attempts with verdicts |
| `POST /api/redteam/run` | Evaluate an ad-hoc prompt `{prompt}` |

## Layout

```
src/
  types.ts          shared types, client modes, security posture
  github-client.ts  GitHubClient interface; mock + HTTP (gateway/local) clients
  mock-data.ts      fixture repos for demo mode
  brief.ts          morning brief aggregation
  approvals.ts      approval queue + draft guard (allow-list, secret scan)
  redteam.ts        injection attempts + guard evaluation
  dashboard.ts      single-file dashboard HTML
  server.ts         HTTP server + JSON APIs
  main.ts           entry point (env config)
test/
  sentinel.test.ts  brief, approvals, red-team, client-mode tests
  server.test.ts    HTTP integration tests
```

## Hack-mas notes

Deadline 2027-01-01 midnight PST. Live demo:
https://sprite-sentinel-can45.sprites.app/ — running on a Sprite in
gateway mode (`/api/health` → `{"ok":true,"mode":"gateway"}`), reading
real public-repo data through the GitHub Sprites connector. The brief
only surfaces public repos; private repo names never reach the public
dashboard.
