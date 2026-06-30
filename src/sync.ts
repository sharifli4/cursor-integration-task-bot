import { makeIssueDraft, makeSpecRemovedComment, makeSpecUpdatedComment } from "./issue-template.js";
import { resolveRoute } from "./router.js";
import { detectSpecFiles } from "./spec-detector.js";
import type { BotConfig, GitHubClient, IntegrationSpec, PullRequestContext, SyncResult } from "./types.js";

function makeMissingRouteMarker(pr: PullRequestContext, specPath: string): string {
  return `<!-- cursor-integration-task missing-route sourceRepo="${pr.sourceRepo}" pr="${pr.number}" specPath="${specPath}" -->`;
}

function missingRouteComment(pr: PullRequestContext, specPath: string, marker: string): string {
  return `${marker}

No integration target route is configured for \`${specPath}\` in \`${pr.sourceRepo}\`. Add a matching route to the Cursor integration task bot config.`;
}

function makeRemovalMarker(spec: IntegrationSpec): string {
  return `<!-- cursor-integration-task removed sourceRepo="${spec.sourceRepo}" pr="${spec.prNumber}" specPath="${spec.path}" -->`;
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
    const route = resolveRoute(config, pr.sourceRepo, changedSpec.path);

    if (!route) {
      const marker = makeMissingRouteMarker(pr, changedSpec.path);

      if (await client.findPullRequestCommentByMarker(pr.sourceRepo, pr.number, marker)) {
        continue;
      }

      const body = missingRouteComment(pr, changedSpec.path, marker);
      await client.commentOnPullRequest(pr.sourceRepo, pr.number, body);
      result.sourceComments.push({ body });
      continue;
    }

    const content =
      changedSpec.status === "removed"
        ? ""
        : await client.readSpecContent(pr.sourceRepo, changedSpec.path, pr.headSha);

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
    const existingIssue = await client.findIssueByMarker(route.targetRepo, draft.marker);

    if (changedSpec.status === "removed") {
      if (existingIssue) {
        const removalMarker = makeRemovalMarker(spec);

        if (!existingIssue.body.includes(removalMarker)) {
          await client.commentOnIssue(route.targetRepo, existingIssue.number, makeSpecRemovedComment(spec));
          await client.updateIssue(route.targetRepo, existingIssue.number, {
            ...draft,
            title: existingIssue.title,
            body: `${existingIssue.body.trimEnd()}\n\n${removalMarker}\n`
          });
        }
      }
      result.skippedSpecs.push(spec);
      continue;
    }

    if (existingIssue) {
      if (existingIssue.title === draft.title && existingIssue.body === draft.body) {
        continue;
      }

      const updated = await client.updateIssue(route.targetRepo, existingIssue.number, draft);
      await client.commentOnIssue(route.targetRepo, existingIssue.number, makeSpecUpdatedComment(spec));
      result.updatedIssues.push(updated);
    } else {
      const created = await client.createIssue(route.targetRepo, draft);
      result.createdIssues.push(created);
    }
  }

  return result;
}
