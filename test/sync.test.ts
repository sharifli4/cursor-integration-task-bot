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

  it("does not update or comment when a repeated sync is unchanged", async () => {
    const client = new DryRunGitHubClient({
      "dosty-project/backend:docs/support-ticket-logging-mobile-integration.md@abc123":
        "# Support Ticket Logging\n\nContract body."
    });

    await syncIntegrationTasks(config, pr, client);
    const second = await syncIntegrationTasks(config, pr, client);

    expect(second.createdIssues).toHaveLength(0);
    expect(second.updatedIssues).toHaveLength(0);
    expect(client.issueComments).toHaveLength(0);
  });

  it("updates an existing issue and comments when spec content changes", async () => {
    const contents = {
      "dosty-project/backend:docs/support-ticket-logging-mobile-integration.md@abc123":
        "# Support Ticket Logging\n\nContract body."
    };
    const client = new DryRunGitHubClient(contents);

    await syncIntegrationTasks(config, pr, client);
    contents["dosty-project/backend:docs/support-ticket-logging-mobile-integration.md@abc123"] =
      "# Support Ticket Logging\n\nChanged contract body.";
    const second = await syncIntegrationTasks(config, pr, client);

    expect(second.createdIssues).toHaveLength(0);
    expect(second.updatedIssues).toHaveLength(1);
    expect(client.issueComments).toHaveLength(1);
    expect(client.issueComments[0]?.body).toContain("was updated");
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

  it("does not repeat missing-route comments for the same source spec", async () => {
    const client = new DryRunGitHubClient({
      "dosty-project/backend:docs/support-ticket-logging-mobile-integration.md@abc123":
        "# Support Ticket Logging\n\nContract body."
    });
    const missingRouteConfig = { ...config, routes: [] };

    const first = await syncIntegrationTasks(missingRouteConfig, pr, client);
    const second = await syncIntegrationTasks(missingRouteConfig, pr, client);

    expect(first.sourceComments).toHaveLength(1);
    expect(second.sourceComments).toHaveLength(0);
    expect(client.prComments).toHaveLength(1);
    expect(client.prComments[0]?.body).toContain("cursor-integration-task missing-route");
  });

  it("comments on an existing issue when a matching spec is removed", async () => {
    const client = new DryRunGitHubClient({
      "dosty-project/backend:docs/support-ticket-logging-mobile-integration.md@abc123":
        "# Support Ticket Logging\n\nContract body."
    });

    await syncIntegrationTasks(config, pr, client);
    const removedPr: PullRequestContext = {
      ...pr,
      changedFiles: [
        { path: "docs/support-ticket-logging-mobile-integration.md", status: "removed" }
      ]
    };
    const result = await syncIntegrationTasks(
      {
        ...config
      },
      removedPr,
      client
    );
    const second = await syncIntegrationTasks(config, removedPr, client);

    expect(result.createdIssues).toHaveLength(0);
    expect(result.updatedIssues).toHaveLength(0);
    expect(result.skippedSpecs).toHaveLength(1);
    expect(second.skippedSpecs).toHaveLength(1);
    expect(client.issueComments).toHaveLength(1);
    expect(client.issueComments[0]?.body).toContain("is no longer present");
  });

  it("creates one issue for each matching spec in a PR", async () => {
    const client = new DryRunGitHubClient({
      "dosty-project/backend:docs/support-ticket-logging-mobile-integration.md@abc123":
        "# Support Ticket Logging\n\nContract body.",
      "dosty-project/backend:docs/refund-processing-mobile-integration.md@abc123":
        "# Refund Processing\n\nContract body."
    });

    const result = await syncIntegrationTasks(
      config,
      {
        ...pr,
        changedFiles: [
          { path: "docs/support-ticket-logging-mobile-integration.md", status: "added" },
          { path: "docs/refund-processing-mobile-integration.md", status: "added" }
        ]
      },
      client
    );

    expect(result.createdIssues).toHaveLength(2);
    expect(result.updatedIssues).toHaveLength(0);
    expect(result.skippedSpecs).toHaveLength(0);
  });

  it("comments on the old issue and creates a new issue for a renamed matching spec", async () => {
    const client = new DryRunGitHubClient({
      "dosty-project/backend:docs/support-ticket-logging-mobile-integration.md@abc123":
        "# Support Ticket Logging\n\nContract body.",
      "dosty-project/backend:docs/customer-support-logging-mobile-integration.md@abc123":
        "# Customer Support Logging\n\nUpdated contract body."
    });

    await syncIntegrationTasks(config, pr, client);
    const result = await syncIntegrationTasks(
      config,
      {
        ...pr,
        changedFiles: [
          {
            path: "docs/customer-support-logging-mobile-integration.md",
            previousPath: "docs/support-ticket-logging-mobile-integration.md",
            status: "renamed"
          }
        ]
      },
      client
    );

    expect(result.skippedSpecs).toHaveLength(1);
    expect(result.createdIssues).toHaveLength(1);
    expect(result.updatedIssues).toHaveLength(0);
    expect(client.issueComments).toHaveLength(1);
    expect(client.issueComments[0]?.body).toContain(
      "docs/support-ticket-logging-mobile-integration.md"
    );
  });
});
