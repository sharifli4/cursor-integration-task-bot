import path from "node:path";
import type { IntegrationSpec, IssueDraft, ResolvedRoute } from "./types.js";

export function makeIssueMarker(spec: IntegrationSpec): string {
  return `<!-- cursor-integration-task sourceRepo="${spec.sourceRepo}" pr="${spec.prNumber}" specPath="${spec.path}" -->`;
}

function titleFromSpec(spec: IntegrationSpec): string {
  const firstHeading = spec.content
    .split("\n")
    .find((line) => line.startsWith("# "))
    ?.replace(/^#\s+/, "")
    .trim();

  return firstHeading || path.basename(spec.path, ".md");
}

export function makeIssueDraft(spec: IntegrationSpec, route: ResolvedRoute): IssueDraft {
  const marker = makeIssueMarker(spec);
  const readableTitle = titleFromSpec(spec);
  const sourceRepoUrl = `https://github.com/${spec.sourceRepo}`;
  const sourceSpecUrl = `${sourceRepoUrl}/blob/${spec.headSha}/${spec.path}`;

  return {
    title: `Integration: ${readableTitle} from ${spec.sourceRepo}#${spec.prNumber}`,
    marker,
    labels: route.labels,
    assignees: route.assignees,
    body: `${marker}

## Source

- Repository: [${spec.sourceRepo}](${sourceRepoUrl})
- Pull request: ${spec.prUrl}
- Spec path: [\`${spec.path}\`](${sourceSpecUrl})
- Commit SHA: \`${spec.headSha}\`

## Integration Spec

${spec.content}
`
  };
}

export function makeFallbackIssueDraft(spec: IntegrationSpec, route: ResolvedRoute): IssueDraft {
  const marker = makeIssueMarker(spec);
  const readableTitle = titleFromSpec(spec);
  const sourceRepoUrl = `https://github.com/${spec.sourceRepo}`;
  const sourceSpecUrl = `${sourceRepoUrl}/blob/${spec.headSha}/${spec.path}`;

  return {
    title: `Integration: ${readableTitle} from ${spec.sourceRepo}#${spec.prNumber}`,
    marker,
    labels: route.labels,
    assignees: route.assignees,
    body: `${marker}

## Source

- Repository: [${spec.sourceRepo}](${sourceRepoUrl})
- Pull request: ${spec.prUrl}
- Spec path: [\`${spec.path}\`](${sourceSpecUrl})
- Commit SHA: \`${spec.headSha}\`

## Integration Spec

The full spec content was omitted because GitHub rejected the issue body size. Use the source spec link above for the complete content.
`
  };
}

export function makeSpecUpdatedComment(spec: IntegrationSpec): string {
  return `Source integration spec \`${spec.path}\` was updated from ${spec.sourceRepo}#${spec.prNumber} at commit \`${spec.headSha}\`.`;
}

export function makeSpecRemovedComment(spec: IntegrationSpec): string {
  return `Source integration spec \`${spec.path}\` is no longer present in ${spec.sourceRepo}#${spec.prNumber}. This issue was not closed automatically.`;
}

export function makeSpecBodyOmittedComment(spec: IntegrationSpec, error: unknown): string {
  return `The full integration spec content for \`${spec.path}\` from ${spec.sourceRepo}#${spec.prNumber} was omitted because GitHub rejected the issue body: ${errorMessage(error)}`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
