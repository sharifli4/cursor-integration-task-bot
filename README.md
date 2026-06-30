# Cursor Integration Task Bot

Creates GitHub integration tasks from pull requests that contain integration spec files.

When a watched backend/API pull request adds or changes a configured integration spec path, the bot creates or updates a GitHub Issue in the mapped integration repo. It uses hidden markers to avoid duplicate issues and comments across repeated runs.

## Requirements

- Node.js 20+
- npm
- A GitHub token with access to the watched source repos and target integration repos

## Install

```bash
npm ci
```

## Configure Routes

Copy or edit `config.example.yaml`.

```yaml
watchedRepos:
  - dosty-project/backend
  - dosty-project/api

specPatterns:
  - docs/*-integration.md

routes:
  - sourceRepo: dosty-project/backend
    pathPattern: docs/*-integration.md
    targetRepo: dosty-project/mobile
    labels:
      - integration
      - backend-contract
```

Routing precedence is:

1. `sourceRepo` plus matching `pathPattern`
2. `sourceRepo` default route
3. global default route

If a matching spec has no route, the bot comments once on the source PR with a missing-route message.

## Event Input

The CLI expects a normalized PR event JSON file:

```json
{
  "sourceRepo": "dosty-project/backend",
  "number": 123,
  "title": "Add example integration spec",
  "htmlUrl": "https://github.com/dosty-project/backend/pull/123",
  "headSha": "abc123",
  "changedFiles": [
    {
      "path": "docs/example-integration.md",
      "status": "added"
    }
  ]
}
```

`changedFiles[].status` must be one of `added`, `modified`, `removed`, or `renamed`. For renamed files, include `previousPath` when available.

## Run Locally

Use the included fixture and example config:

```bash
npm run dry-run
```

Expected summary:

```json
{
  "created": 1,
  "updated": 0,
  "sourceComments": 0,
  "skipped": 0
}
```

## Run Against GitHub

Set a token, then run the CLI with your config and normalized event file:

```bash
export GITHUB_TOKEN="..."
npx tsx src/cli.ts --config config.example.yaml --event .cursor-integration-pr-event.json
```

Required GitHub access:

- Source PR metadata and changed files read
- Source content read at the PR head SHA
- Source PR comments read/write
- Target issue search/read/create/update
- Target issue comments create

## Cursor Automation Setup

Create a Cursor Automation with GitHub pull request triggers for the watched backend/API repositories.

The automation should:

1. Build `.cursor-integration-pr-event.json` from the PR payload and changed files.
2. Run `npm ci`.
3. Run:

```bash
npx tsx src/cli.ts --config config.example.yaml --event .cursor-integration-pr-event.json
```

Use `docs/automation-draft.md` as the setup checklist.

## Development

```bash
npm run check
npm test
npm run dry-run
```
