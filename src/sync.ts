import {
  makeFallbackIssueDraft,
  makeIssueDraft,
  makeSpecBodyOmittedComment,
  makeSpecRemovedComment,
  makeSpecUpdatedComment
} from "./issue-template.js";
import { resolveRoute } from "./router.js";
import { detectSpecFiles } from "./spec-detector.js";
import type {
  BotConfig,
  ChangedFile,
  GitHubClient,
  GitHubIssue,
  IntegrationSpec,
  IssueDraft,
  PullRequestContext,
  ResolvedRoute,
  SyncResult
} from "./types.js";

const GITHUB_OPERATION_ATTEMPTS = 3;

function makeMissingRouteMarker(pr: PullRequestContext, specPath: string): string {
  return `<!-- cursor-integration-task missing-route sourceRepo="${pr.sourceRepo}" pr="${pr.number}" specPath="${specPath}" -->`;
}

function missingRouteComment(pr: PullRequestContext, specPath: string, marker: string): string {
  return `${marker}

No integration target route is configured for \`${specPath}\` in \`${pr.sourceRepo}\`. Add a matching route to the Cursor integration task bot config.`;
}

function makeSyncFailureMarker(pr: PullRequestContext, specPath: string): string {
  return `<!-- cursor-integration-task sync-failure sourceRepo="${pr.sourceRepo}" pr="${pr.number}" specPath="${specPath}" -->`;
}

function syncFailureComment(pr: PullRequestContext, specPath: string, error: unknown): string {
  return `${makeSyncFailureMarker(pr, specPath)}

Failed to sync integration spec \`${specPath}\` from \`${pr.sourceRepo}\` after ${GITHUB_OPERATION_ATTEMPTS} GitHub API attempts.

- Pull request: ${pr.htmlUrl}
- Commit SHA: \`${pr.headSha}\`
- Failure: ${errorMessage(error)}

Fix the failure above and rerun the sync.`;
}

function makeRemovalMarker(spec: IntegrationSpec): string {
  return `<!-- cursor-integration-task removed sourceRepo="${spec.sourceRepo}" pr="${spec.prNumber}" specPath="${spec.path}" -->`;
}

async function withGitHubRetries<T>(
  operation: () => Promise<T>,
  shouldRetry: (error: unknown) => boolean = () => true
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= GITHUB_OPERATION_ATTEMPTS; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;

      if (attempt === GITHUB_OPERATION_ATTEMPTS || !shouldRetry(error)) {
        throw error;
      }
    }
  }

  throw lastError;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isOversizedIssueBodyError(error: unknown): boolean {
  const message = errorMessage(error).toLowerCase();

  return (
    message.includes("body is too long") ||
    message.includes("body too large") ||
    message.includes("body size") ||
    message.includes("maximum body") ||
    message.includes("too_large") ||
    message.includes("unprocessable") ||
    (message.includes("422") && message.includes("body"))
  );
}

async function commentOnSyncFailure(
  client: GitHubClient,
  pr: PullRequestContext,
  specPath: string,
  error: unknown,
  result: SyncResult
): Promise<void> {
  const body = syncFailureComment(pr, specPath, error);

  try {
    await withGitHubRetries(() => client.commentOnPullRequest(pr.sourceRepo, pr.number, body));
  } catch {
    throw error instanceof Error ? error : new Error(errorMessage(error));
  }

  result.sourceComments.push({ body });
}

async function createIssueWithFallback(
  client: GitHubClient,
  targetRepo: string,
  spec: IntegrationSpec,
  route: ResolvedRoute,
  draft: IssueDraft
): Promise<GitHubIssue> {
  try {
    return await withGitHubRetries(() => client.createIssue(targetRepo, draft), (error) => {
      return !isOversizedIssueBodyError(error);
    });
  } catch (error) {
    if (!isOversizedIssueBodyError(error)) {
      throw error;
    }

    const fallbackDraft = makeFallbackIssueDraft(spec, route);
    const issue = await withGitHubRetries(() => client.createIssue(targetRepo, fallbackDraft));
    await withGitHubRetries(() =>
      client.commentOnIssue(targetRepo, issue.number, makeSpecBodyOmittedComment(spec, error))
    );
    return issue;
  }
}

async function updateIssueWithFallback(
  client: GitHubClient,
  targetRepo: string,
  issueNumber: number,
  spec: IntegrationSpec,
  route: ResolvedRoute,
  draft: IssueDraft
): Promise<GitHubIssue> {
  try {
    return await withGitHubRetries(() => client.updateIssue(targetRepo, issueNumber, draft), (error) => {
      return !isOversizedIssueBodyError(error);
    });
  } catch (error) {
    if (!isOversizedIssueBodyError(error)) {
      throw error;
    }

    const fallbackDraft = makeFallbackIssueDraft(spec, route);
    const issue = await withGitHubRetries(() =>
      client.updateIssue(targetRepo, issueNumber, fallbackDraft)
    );
    await withGitHubRetries(() =>
      client.commentOnIssue(targetRepo, issue.number, makeSpecBodyOmittedComment(spec, error))
    );
    return issue;
  }
}

export async function syncIntegrationTasks(
  config: BotConfig,
  pr: PullRequestContext,
  client: GitHubClient
): Promise<SyncResult> {
  const result: SyncResult = {
    createdIssues: [],
    updatedIssues: [],
    sourceComments: [],
    skippedSpecs: []
  };

  if (!config.watchedRepos.includes(pr.sourceRepo)) {
    return result;
  }

  const changedSpecs = detectSpecFiles(pr.changedFiles, config.specPatterns);

  for (const changedSpec of changedSpecs) {
    try {
      await syncChangedSpec(config, pr, client, changedSpec, result);
    } catch (error) {
      await commentOnSyncFailure(client, pr, changedSpec.path, error, result);
    }
  }

  return result;
}

async function syncChangedSpec(
  config: BotConfig,
  pr: PullRequestContext,
  client: GitHubClient,
  changedSpec: ChangedFile,
  result: SyncResult
): Promise<void> {
  const route = resolveRoute(config, pr.sourceRepo, changedSpec.path);

  if (!route) {
    const marker = makeMissingRouteMarker(pr, changedSpec.path);

    if (
      await withGitHubRetries(() =>
        client.findPullRequestCommentByMarker(pr.sourceRepo, pr.number, marker)
      )
    ) {
      return;
    }

    const body = missingRouteComment(pr, changedSpec.path, marker);
    await withGitHubRetries(() => client.commentOnPullRequest(pr.sourceRepo, pr.number, body));
    result.sourceComments.push({ body });
    return;
  }

  const content =
    changedSpec.status === "removed"
      ? ""
      : await withGitHubRetries(() =>
          client.readSpecContent(pr.sourceRepo, changedSpec.path, pr.headSha)
        );

  const spec: IntegrationSpec = {
    sourceRepo: pr.sourceRepo,
    prNumber: pr.number,
    prTitle: pr.title,
    prUrl: pr.htmlUrl,
    headSha: pr.headSha,
    path: changedSpec.path,
    status: changedSpec.status,
    content
  };

  const draft = makeIssueDraft(spec, route);
  const fallbackDraft = makeFallbackIssueDraft(spec, route);
  const existingIssue = await withGitHubRetries(() =>
    client.findIssueByMarker(route.targetRepo, draft.marker)
  );

  if (changedSpec.status === "removed") {
    if (existingIssue) {
      const removalMarker = makeRemovalMarker(spec);

      if (!existingIssue.body.includes(removalMarker)) {
        await withGitHubRetries(() =>
          client.commentOnIssue(route.targetRepo, existingIssue.number, makeSpecRemovedComment(spec))
        );
        await withGitHubRetries(() =>
          client.updateIssue(route.targetRepo, existingIssue.number, {
            ...draft,
            title: existingIssue.title,
            body: `${existingIssue.body.trimEnd()}\n\n${removalMarker}\n`
          })
        );
      }
    }
    result.skippedSpecs.push(spec);
    return;
  }

  if (existingIssue) {
    if (
      existingIssue.title === draft.title &&
      (existingIssue.body === draft.body || existingIssue.body === fallbackDraft.body)
    ) {
      return;
    }

    const updated = await updateIssueWithFallback(
      client,
      route.targetRepo,
      existingIssue.number,
      spec,
      route,
      draft
    );
    await withGitHubRetries(() =>
      client.commentOnIssue(route.targetRepo, existingIssue.number, makeSpecUpdatedComment(spec))
    );
    result.updatedIssues.push(updated);
  } else {
    const created = await createIssueWithFallback(client, route.targetRepo, spec, route, draft);
    result.createdIssues.push(created);
  }
}
