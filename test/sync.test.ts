import { describe, expect, it } from "vitest";
import { DryRunGitHubClient } from "../src/dry-run-client.js";
import { syncIntegrationTasks } from "../src/sync.js";
import type { BotConfig, GitHubClient, GitHubIssue, IssueDraft, PullRequestContext } from "../src/types.js";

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

type GitHubOperation = keyof GitHubClient;

class FailingGitHubClient implements GitHubClient {
  public readonly attempts = new Map<GitHubOperation, number>();

  constructor(
    private readonly delegate: DryRunGitHubClient,
    public readonly failures: Partial<Record<GitHubOperation, Error[]>> = {}
  ) {}

  get prComments() {
    return this.delegate.prComments;
  }

  get issueComments() {
    return this.delegate.issueComments;
  }

  async readSpecContent(repo: string, path: string, ref: string): Promise<string> {
    await this.fail("readSpecContent");
    return this.delegate.readSpecContent(repo, path, ref);
  }

  async findIssueByMarker(repo: string, marker: string): Promise<GitHubIssue | null> {
    await this.fail("findIssueByMarker");
    return this.delegate.findIssueByMarker(repo, marker);
  }

  async findPullRequestCommentByMarker(repo: string, prNumber: number, marker: string): Promise<boolean> {
    await this.fail("findPullRequestCommentByMarker");
    return this.delegate.findPullRequestCommentByMarker(repo, prNumber, marker);
  }

  async createIssue(repo: string, draft: IssueDraft): Promise<GitHubIssue> {
    await this.fail("createIssue");
    return this.delegate.createIssue(repo, draft);
  }

  async updateIssue(repo: string, issueNumber: number, draft: IssueDraft): Promise<GitHubIssue> {
    await this.fail("updateIssue");
    return this.delegate.updateIssue(repo, issueNumber, draft);
  }

  async commentOnIssue(repo: string, issueNumber: number, body: string): Promise<void> {
    await this.fail("commentOnIssue");
    await this.delegate.commentOnIssue(repo, issueNumber, body);
  }

  async commentOnPullRequest(repo: string, prNumber: number, body: string): Promise<void> {
    await this.fail("commentOnPullRequest");
    await this.delegate.commentOnPullRequest(repo, prNumber, body);
  }

  private async fail(operation: GitHubOperation): Promise<void> {
    this.attempts.set(operation, (this.attempts.get(operation) ?? 0) + 1);
    const error = this.failures[operation]?.shift();

    if (error) {
      throw error;
    }
  }
}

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

  it("retries transient read failures before creating an issue", async () => {
    const client = new FailingGitHubClient(
      new DryRunGitHubClient({
        "dosty-project/backend:docs/support-ticket-logging-mobile-integration.md@abc123":
          "# Support Ticket Logging\n\nContract body."
      }),
      {
        readSpecContent: [new Error("temporary read failure"), new Error("temporary read failure")]
      }
    );

    const result = await syncIntegrationTasks(config, pr, client);

    expect(result.createdIssues).toHaveLength(1);
    expect(client.attempts.get("readSpecContent")).toBe(3);
  });

  it("retries transient create failures before succeeding", async () => {
    const client = new FailingGitHubClient(
      new DryRunGitHubClient({
        "dosty-project/backend:docs/support-ticket-logging-mobile-integration.md@abc123":
          "# Support Ticket Logging\n\nContract body."
      }),
      {
        createIssue: [new Error("temporary create failure"), new Error("temporary create failure")]
      }
    );

    const result = await syncIntegrationTasks(config, pr, client);

    expect(result.createdIssues).toHaveLength(1);
    expect(client.attempts.get("createIssue")).toBe(3);
  });

  it("retries transient update failures before succeeding", async () => {
    const contents = {
      "dosty-project/backend:docs/support-ticket-logging-mobile-integration.md@abc123":
        "# Support Ticket Logging\n\nContract body."
    };
    const client = new FailingGitHubClient(new DryRunGitHubClient(contents));

    await syncIntegrationTasks(config, pr, client);
    contents["dosty-project/backend:docs/support-ticket-logging-mobile-integration.md@abc123"] =
      "# Support Ticket Logging\n\nChanged contract body.";
    client.failures.updateIssue = [
      new Error("temporary update failure"),
      new Error("temporary update failure")
    ];

    const result = await syncIntegrationTasks(config, pr, client);

    expect(result.updatedIssues).toHaveLength(1);
    expect(client.attempts.get("updateIssue")).toBe(3);
  });

  it("comments on the source PR after persistent create failure and continues other specs", async () => {
    const client = new FailingGitHubClient(
      new DryRunGitHubClient({
        "dosty-project/backend:docs/support-ticket-logging-mobile-integration.md@abc123":
          "# Support Ticket Logging\n\nContract body.",
        "dosty-project/backend:docs/refund-processing-mobile-integration.md@abc123":
          "# Refund Processing\n\nContract body."
      }),
      {
        createIssue: [
          new Error("persistent create failure"),
          new Error("persistent create failure"),
          new Error("persistent create failure")
        ]
      }
    );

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

    expect(result.createdIssues).toHaveLength(1);
    expect(result.sourceComments).toHaveLength(1);
    expect(client.prComments[0]?.body).toContain("persistent create failure");
    expect(client.prComments[0]?.body).toContain("docs/support-ticket-logging-mobile-integration.md");
  });

  it("comments on the source PR after persistent read failure and continues other specs", async () => {
    const client = new FailingGitHubClient(
      new DryRunGitHubClient({
        "dosty-project/backend:docs/refund-processing-mobile-integration.md@abc123":
          "# Refund Processing\n\nContract body."
      }),
      {
        readSpecContent: [
          new Error("persistent read failure"),
          new Error("persistent read failure"),
          new Error("persistent read failure")
        ]
      }
    );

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

    expect(result.createdIssues).toHaveLength(1);
    expect(result.sourceComments).toHaveLength(1);
    expect(client.prComments[0]?.body).toContain("persistent read failure");
    expect(client.prComments[0]?.body).toContain("docs/support-ticket-logging-mobile-integration.md");
  });

  it("creates a fallback issue and comments when the full spec body is oversized", async () => {
    const client = new FailingGitHubClient(
      new DryRunGitHubClient({
        "dosty-project/backend:docs/support-ticket-logging-mobile-integration.md@abc123":
          "# Support Ticket Logging\n\nContract body too large."
      }),
      {
        createIssue: [
          new Error("GitHub API POST /repos/dosty-project/mobile/issues failed with 422: Body is too long")
        ]
      }
    );

    const result = await syncIntegrationTasks(config, pr, client);

    expect(result.createdIssues).toHaveLength(1);
    expect(result.createdIssues[0]?.body).toContain("cursor-integration-task");
    expect(result.createdIssues[0]?.body).toContain(pr.htmlUrl);
    expect(result.createdIssues[0]?.body).not.toContain("Contract body too large.");
    expect(client.issueComments).toHaveLength(1);
    expect(client.issueComments[0]?.body).toContain("Body is too long");
  });

  it("does not use fallback issue bodies for non-body validation failures", async () => {
    const client = new FailingGitHubClient(
      new DryRunGitHubClient({
        "dosty-project/backend:docs/support-ticket-logging-mobile-integration.md@abc123":
          "# Support Ticket Logging\n\nContract body."
      }),
      {
        createIssue: [
          new Error("GitHub API POST /repos/dosty-project/mobile/issues failed with 422: Unprocessable Entity: title is invalid"),
          new Error("GitHub API POST /repos/dosty-project/mobile/issues failed with 422: Unprocessable Entity: title is invalid"),
          new Error("GitHub API POST /repos/dosty-project/mobile/issues failed with 422: Unprocessable Entity: title is invalid")
        ]
      }
    );

    const result = await syncIntegrationTasks(config, pr, client);

    expect(result.createdIssues).toHaveLength(0);
    expect(result.sourceComments).toHaveLength(1);
    expect(client.issueComments).toHaveLength(0);
    expect(client.prComments[0]?.body).toContain("title is invalid");
  });

  it("updates a fallback issue body and comments when the full spec body is oversized", async () => {
    const contents = {
      "dosty-project/backend:docs/support-ticket-logging-mobile-integration.md@abc123":
        "# Support Ticket Logging\n\nContract body."
    };
    const client = new FailingGitHubClient(new DryRunGitHubClient(contents));

    await syncIntegrationTasks(config, pr, client);
    contents["dosty-project/backend:docs/support-ticket-logging-mobile-integration.md@abc123"] =
      "# Support Ticket Logging\n\nChanged contract body too large.";
    client.failures.updateIssue = [
      new Error("GitHub API PATCH /repos/dosty-project/mobile/issues/1 failed with 422: body too large")
    ];

    const result = await syncIntegrationTasks(config, pr, client);

    expect(result.updatedIssues).toHaveLength(1);
    expect(result.updatedIssues[0]?.body).toContain("cursor-integration-task");
    expect(result.updatedIssues[0]?.body).toContain(pr.htmlUrl);
    expect(result.updatedIssues[0]?.body).not.toContain("Changed contract body too large.");
    expect(client.issueComments.some((comment) => comment.body.includes("body too large"))).toBe(true);
  });

  it("rethrows the original sync failure when source PR failure commenting fails", async () => {
    const client = new FailingGitHubClient(
      new DryRunGitHubClient({
        "dosty-project/backend:docs/support-ticket-logging-mobile-integration.md@abc123":
          "# Support Ticket Logging\n\nContract body."
      }),
      {
        createIssue: [
          new Error("persistent create failure"),
          new Error("persistent create failure"),
          new Error("persistent create failure")
        ],
        commentOnPullRequest: [
          new Error("comment failure"),
          new Error("comment failure"),
          new Error("comment failure")
        ]
      }
    );

    await expect(syncIntegrationTasks(config, pr, client)).rejects.toThrow("persistent create failure");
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
