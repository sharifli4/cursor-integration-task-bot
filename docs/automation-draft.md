# Cursor Automation Draft

Name: Integration Task Bot

Description: Detects integration spec changes in watched backend/API pull requests and syncs them to GitHub Issues in mapped integration repos.

Trigger: GitHub pull request opened and pushed/synchronized for the watched backend/API repositories.

Required tools:
- Read pull request files.
- Comment on pull requests for failures or missing routing.
- Run repository commands.

Instructions:
When a watched PR opens or receives a new push, create `.cursor-integration-pr-event.json` from the PR payload and changed files. The JSON must match the CLI schema:
- `sourceRepo`
- `number`
- `title`
- `htmlUrl`
- `headSha`
- `changedFiles` entries with `path`, `status`, and optional `previousPath`

Then run `npm ci`, then run:

`npx tsx src/cli.ts --config config.example.yaml --event .cursor-integration-pr-event.json`

Use the result to report only failures that need maintainer action. Do not comment on successful repeated syncs.

To finish in the Automations editor:
- Select the exact backend/API repositories.
- Select the pull request opened and pushed-to-PR trigger events.
- Ensure `GITHUB_TOKEN` or an equivalent secret is available.
- Ensure permissions cover source PR metadata and changed files read, source content read at the PR head SHA, source PR comments read/write, target issue search/read/create/update, and target issue comments create.
