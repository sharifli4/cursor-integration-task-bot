# Cursor Integration Task Bot Design

## Purpose

Build a Cursor Automation bot that supports integration-driven development across repositories. When a watched backend or API repository opens or updates a pull request containing an integration spec, the bot creates or updates the corresponding GitHub Issue in the integration repo that must implement that spec.

The first target workflow is:

1. A source repo such as `backend` or `api` opens or updates a pull request.
2. The pull request changes one or more integration spec Markdown files.
3. The bot detects those spec files by configured path patterns.
4. The bot creates or updates one GitHub Issue per spec in the mapped integration repo.
5. The GitHub Issue embeds the full integration spec and links back to the source pull request.

## Goals

- Detect integration specs in watched pull requests without relying on free-form prose inference.
- Route each integration spec to the correct target repo through deterministic configuration.
- Create exactly one GitHub Issue per source PR/spec file pair.
- Update the existing issue when the source spec changes.
- Keep source pull requests quiet unless there is an action failure or missing routing configuration.
- Require only the GitHub permissions needed to read source pull requests and write target issues.

## Non-Goals

- Generating implementation code for the integration repo.
- Automatically closing integration issues when the source PR closes or merges.
- Guessing target repos from natural language inside the spec.
- Requiring every integration spec to carry machine-readable metadata.
- Replacing existing human review of integration contracts.

## Architecture

The bot runs as a Cursor Automation triggered by GitHub pull request events for watched source repositories. The automation receives or fetches the PR context, lists changed files, filters those files through integration spec path patterns, reads matching Markdown content from the PR head, and syncs matching specs into GitHub Issues in target integration repositories.

```mermaid
flowchart LR
  prEvent["GitHub PR Event"] --> cursorAutomation["Cursor Automation"]
  cursorAutomation --> changedFiles["Changed Files"]
  changedFiles --> specDetector["Spec Detector"]
  specDetector --> routeConfig["Routing Config"]
  routeConfig --> issueSync["Issue Sync"]
  issueSync --> targetIssue["GitHub Issue"]
  issueSync --> sourcePrComment["Source PR Comment"]
```

Routing and idempotency are rule-based. The automation can format the issue title and body, but it must not infer repo ownership from prose when a mapping is missing.

## Trigger Events

The automation should run on these pull request events:

- `opened`
- `reopened`
- `synchronize`
- `edited`

The required behavior is the same for each event: inspect the current pull request state and converge target GitHub Issues to match the current integration specs.

## Integration Spec Detection

The bot detects integration specs from changed Markdown file paths. The initial pattern is:

- `docs/*-integration.md`

The config should support adding more patterns later, such as:

- `docs/**/*-integration.md`
- `docs/**/*-mobile-integration.md`
- `integration-specs/**/*.md`

If no changed files match configured patterns, the bot exits without commenting or creating issues.

## Routing Configuration

The bot uses a small deterministic config file that declares:

- Watched source repositories.
- Integration spec path patterns.
- Target integration repo mappings.
- Optional default labels and assignees for created issues.

Mapping precedence is:

1. Source repo plus specific path pattern.
2. Source repo default.
3. Global default, if configured.

If a PR contains a matching integration spec but no mapping resolves, the bot comments on the source PR with the unmatched spec path and asks maintainers to update the bot config. It must not guess a target repo.

Example configuration shape:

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

  - sourceRepo: dosty-project/api
    pathPattern: docs/*-integration.md
    targetRepo: dosty-project/mobile
    labels:
      - integration
      - api-contract
```

## GitHub Issue Sync

For each detected spec, the bot creates or updates one issue in the mapped integration repo.

The issue title should be stable and human-readable:

```text
Integration: <spec title or filename> from <source repo>#<pr number>
```

The issue body should contain:

- Source repository link.
- Source pull request link.
- Source spec path.
- Source commit SHA.
- Full embedded Markdown spec.
- Stable hidden marker for idempotent lookup.

The marker should uniquely identify the source repo, pull request, and spec path:

```html
<!-- cursor-integration-task sourceRepo="dosty-project/backend" pr="123" specPath="docs/foo-integration.md" -->
```

Before creating an issue, the bot searches the target repo for an open or closed issue containing that marker. If found, it updates the issue body instead of creating a duplicate.

When updating an existing issue after a PR change, the bot updates the embedded spec content and source commit SHA. It also adds a short comment to the issue noting that the source spec was updated.

If a single PR contains multiple integration specs, the bot creates or updates one issue per spec file.

## Source PR Comments

The bot should not comment on every successful run. It should comment on the source PR only when maintainers need to act:

- A matching spec was detected but no target repo mapping exists.
- GitHub issue creation or update failed.
- The bot lacks required permissions.

By default, successful runs do not comment on the source PR. A future config flag may enable one concise creation comment that links the integration issue, but repeated sync comments should remain disabled.

## Deleted Or Renamed Specs

If a previously synced spec is removed from the pull request, the bot should not automatically close the target issue. Instead, it should comment on the existing integration issue that the source spec file is no longer present in the PR.

Renames should be treated as a deleted old spec and a new spec unless GitHub's changed-file metadata gives enough information to preserve identity safely. The stable identity for the first version is source repo, PR number, and spec path.

## Permissions

The automation needs these GitHub permissions:

- Read pull request metadata in watched source repos.
- Read changed files and file contents from source pull request heads.
- Write pull request comments in watched source repos for failures or missing config.
- Read issues in target integration repos.
- Create and update issues in target integration repos.
- Create issue comments in target integration repos.

It does not need write access to repository contents.

## Error Handling

The bot should favor deterministic, recoverable behavior:

- No matching spec files: exit successfully with no side effects.
- Missing route: comment on the source PR with the spec path and missing mapping.
- GitHub API failure: retry transient failures, then comment on the source PR if the failure persists.
- Missing issue permission: comment on the source PR with the target repo and permission that failed.
- Oversized issue body: create the issue with source metadata and a link to the spec, then comment with the failure details.

All failures should include enough context to fix configuration or permissions without inspecting bot internals.

## Acceptance Criteria

- A watched PR that adds `docs/example-integration.md` creates one GitHub Issue in the mapped integration repo.
- The created issue embeds the full Markdown spec.
- The created issue includes links to the source PR and source spec path.
- The created issue includes the source commit SHA.
- Re-running the bot for the same PR/spec updates the existing issue instead of creating a duplicate.
- Updating the spec in the PR updates the existing issue body and adds one issue comment noting the update.
- A PR with two matching spec files creates two separate issues.
- A PR with no matching spec files creates no issues and no comments.
- A matching spec with no route mapping causes a source PR comment and no target issue.
- GitHub API failures are reported on the source PR after retries fail.

## Testing Strategy

Unit tests should cover:

- Changed-file path matching.
- Routing precedence.
- Stable marker generation.
- Issue title and body rendering.
- Existing issue lookup.
- Missing mapping behavior.

Integration-style tests should use GitHub API fixtures or a dry-run adapter to cover:

- Create issue flow.
- Update issue flow.
- Multiple specs in one PR.
- Missing permission or API failure flow.
- Deleted spec notification flow.

The implementation should include a dry-run mode or fixture-based local runner so the automation can be verified without creating real GitHub Issues during development.
