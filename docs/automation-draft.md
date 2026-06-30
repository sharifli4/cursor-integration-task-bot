# Cursor Automation Draft

Name: Integration Task Bot

Description: Detects integration spec changes in watched backend/API pull requests and syncs them to GitHub Issues in mapped integration repos.

Trigger: GitHub pull request opened and pushed/synchronized for the watched backend/API repositories.

Required tools:
- Read pull request files.
- Comment on pull requests for failures or missing routing.
- Run repository commands.

Instructions:
When a watched PR opens or receives a new push, run `npm ci`, then run:

`npm run build && node dist/cli.js --config config.example.yaml --event "$CURSOR_GIT_EVENT_PATH"`

Use the result to report only failures that need maintainer action. Do not comment on successful repeated syncs.

To finish in the Automations editor:
- Select the exact backend/API repositories.
- Select the pull request opened and pushed-to-PR trigger events.
- Ensure the automation has a GitHub token or integration permission that can read source PR files and write issues in target integration repos.
