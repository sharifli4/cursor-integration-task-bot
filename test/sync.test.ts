import { describe, expect, it } from "vitest";
import { DryRunGitHubClient } from "../src/dry-run-client.js";
import { syncIntegrationTasks } from "../src/sync.js";
import type { BotConfig, PullRequestContext } from "../src/types.js";

const config: BotConfig = {
  watchedRepos: ["dosty-project/backend"],
  specPatterns: ["docs/*-integration.md"],
  routes: [
    {
      sourceRepo: "dosty-project/backend",
      pathPattern: "docs/*-integration.md",
      targetRepo: "dosty-project/mobile",
      labels: ["integration"]
    }
  ]
};

const pr: PullRequestContext = {
  sourceRepo: "dosty-project/backend",
  number: 123,
  title: "Add support logging spec",
  htmlUrl: "https://github.com/dosty-project/backend/pull/123",
  headSha: "abc123",
  changedFiles: [{ path: "docs/support-ticket-logging-mobile-integration.md", status: "added" }]
};

describe("syncIntegrationTasks", () => {
  it("creates one issue for a matching spec", async () => {
    const client = new DryRunGitHubClient({
      "dosty-project/backend:docs/support-ticket-logging-mobile-integration.md@abc123":
        "# Support Ticket Logging\n\nContract body."
    });

    const result = await syncIntegrationTasks(config, pr, client);

    expect(result.createdIssues).toHaveLength(1);
    expect(result.updatedIssues).toHaveLength(0);
    expect(result.sourceComments).toHaveLength(0);
  });

  it("updates an existing issue on repeated sync", async () => {
    const client = new DryRunGitHubClient({
      "dosty-project/backend:docs/support-ticket-logging-mobile-integration.md@abc123":
        "# Support Ticket Logging\n\nContract body."
    });

    await syncIntegrationTasks(config, pr, client);
    const second = await syncIntegrationTasks(config, pr, client);

    expect(second.createdIssues).toHaveLength(0);
    expect(second.updatedIssues).toHaveLength(1);
  });

  it("comments on the source PR when a route is missing", async () => {
    const client = new DryRunGitHubClient({
      "dosty-project/backend:docs/support-ticket-logging-mobile-integration.md@abc123":
        "# Support Ticket Logging\n\nContract body."
    });

    const result = await syncIntegrationTasks({ ...config, routes: [] }, pr, client);

    expect(result.createdIssues).toHaveLength(0);
    expect(result.sourceComments[0]?.body).toContain("No integration target route");
  });
});
