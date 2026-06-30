import { describe, expect, it, vi } from "vitest";
import { GitHubRestClient } from "../src/github-client.js";
import type { IssueDraft } from "../src/types.js";

const issueResponse = {
  number: 42,
  html_url: "https://github.com/dosty-project/mobile/issues/42",
  title: "Build integration",
  body: "Body with <!-- marker -->",
  state: "open"
};

const draft: IssueDraft = {
  title: "Build integration",
  body: "Body with <!-- marker -->",
  marker: "<!-- marker -->",
  labels: ["integration"],
  assignees: ["octocat"]
};

describe("GitHubRestClient", () => {
  it("reads file contents from a PR head SHA", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ content: Buffer.from("hello").toString("base64"), encoding: "base64" })
    });

    const client = new GitHubRestClient("token", fetchImpl);
    await expect(
      client.readSpecContent("dosty-project/backend", "docs/foo.md", "abc123")
    ).resolves.toBe("hello");

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.github.com/repos/dosty-project/backend/contents/docs%2Ffoo.md?ref=abc123",
      expect.objectContaining({ method: "GET" })
    );
  });

  it("rejects non-base64 file content responses", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ content: "hello", encoding: "utf-8" })
    });

    const client = new GitHubRestClient("token", fetchImpl);

    await expect(
      client.readSpecContent("dosty-project/backend", "docs/foo.md", "abc123")
    ).rejects.toThrow("Unsupported GitHub content encoding: utf-8");
  });

  it("findIssueByMarker searches GitHub issues and returns the issue containing the marker", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [
          { ...issueResponse, number: 1, body: "different body" },
          issueResponse
        ]
      })
    });

    const client = new GitHubRestClient("token", fetchImpl);

    await expect(client.findIssueByMarker("dosty-project/mobile", "<!-- marker -->")).resolves.toEqual({
      number: 42,
      htmlUrl: "https://github.com/dosty-project/mobile/issues/42",
      title: "Build integration",
      body: "Body with <!-- marker -->",
      state: "open"
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.github.com/search/issues?q=%3C!--%20marker%20--%3E%20repo%3Adosty-project%2Fmobile%20type%3Aissue",
      expect.objectContaining({ method: "GET" })
    );
  });

  it("findIssueByMarker returns null when no issue body contains the marker", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ items: [{ ...issueResponse, body: "different body" }] })
    });

    const client = new GitHubRestClient("token", fetchImpl);

    await expect(client.findIssueByMarker("dosty-project/mobile", "<!-- marker -->")).resolves.toBeNull();
  });

  it("createIssue POSTs draft fields and maps the GitHub response", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => issueResponse
    });

    const client = new GitHubRestClient("token", fetchImpl);

    await expect(client.createIssue("dosty-project/mobile", draft)).resolves.toEqual({
      number: 42,
      htmlUrl: "https://github.com/dosty-project/mobile/issues/42",
      title: "Build integration",
      body: "Body with <!-- marker -->",
      state: "open"
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.github.com/repos/dosty-project/mobile/issues",
      expect.objectContaining({
        body: JSON.stringify({
          title: draft.title,
          body: draft.body,
          labels: draft.labels,
          assignees: draft.assignees
        }),
        method: "POST"
      })
    );
  });

  it("updateIssue PATCHes draft fields and maps the GitHub response", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ...issueResponse, title: "Updated integration" })
    });

    const client = new GitHubRestClient("token", fetchImpl);

    await expect(client.updateIssue("dosty-project/mobile", 42, draft)).resolves.toEqual({
      number: 42,
      htmlUrl: "https://github.com/dosty-project/mobile/issues/42",
      title: "Updated integration",
      body: "Body with <!-- marker -->",
      state: "open"
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.github.com/repos/dosty-project/mobile/issues/42",
      expect.objectContaining({
        body: JSON.stringify({
          title: draft.title,
          body: draft.body,
          labels: draft.labels,
          assignees: draft.assignees
        }),
        method: "PATCH"
      })
    );
  });

  it("commentOnIssue POSTs to the issue comments endpoint", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({})
    });

    const client = new GitHubRestClient("token", fetchImpl);

    await client.commentOnIssue("dosty-project/mobile", 42, "hello");

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.github.com/repos/dosty-project/mobile/issues/42/comments",
      expect.objectContaining({
        body: JSON.stringify({ body: "hello" }),
        method: "POST"
      })
    );
  });

  it("commentOnPullRequest delegates to the issue comments endpoint for the PR number", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({})
    });

    const client = new GitHubRestClient("token", fetchImpl);

    await client.commentOnPullRequest("dosty-project/backend", 123, "hello");

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.github.com/repos/dosty-project/backend/issues/123/comments",
      expect.objectContaining({
        body: JSON.stringify({ body: "hello" }),
        method: "POST"
      })
    );
  });

  it("findPullRequestCommentByMarker lists comments and returns true only when one contains the marker", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [{ body: "hello" }, { body: "contains <!-- marker -->" }]
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [{ body: "hello" }]
      });

    const client = new GitHubRestClient("token", fetchImpl);

    await expect(
      client.findPullRequestCommentByMarker("dosty-project/backend", 123, "<!-- marker -->")
    ).resolves.toBe(true);
    await expect(
      client.findPullRequestCommentByMarker("dosty-project/backend", 123, "<!-- marker -->")
    ).resolves.toBe(false);

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.github.com/repos/dosty-project/backend/issues/123/comments?per_page=100&page=1",
      expect.objectContaining({ method: "GET" })
    );
  });

  it("findPullRequestCommentByMarker finds a marker on the second comments page", async () => {
    const firstPage = Array.from({ length: 100 }, (_, index) => ({ body: `comment ${index}` }));
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => firstPage
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [{ body: "contains <!-- marker -->" }]
      });

    const client = new GitHubRestClient("token", fetchImpl);

    await expect(
      client.findPullRequestCommentByMarker("dosty-project/backend", 123, "<!-- marker -->")
    ).resolves.toBe(true);

    expect(fetchImpl).toHaveBeenNthCalledWith(
      1,
      "https://api.github.com/repos/dosty-project/backend/issues/123/comments?per_page=100&page=1",
      expect.objectContaining({ method: "GET" })
    );
    expect(fetchImpl).toHaveBeenNthCalledWith(
      2,
      "https://api.github.com/repos/dosty-project/backend/issues/123/comments?per_page=100&page=2",
      expect.objectContaining({ method: "GET" })
    );
  });

  it("sends GitHub REST headers with requests", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => issueResponse
    });

    const client = new GitHubRestClient("token", fetchImpl);

    await client.createIssue("dosty-project/mobile", draft);

    expect(fetchImpl).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: "Bearer token",
          "Content-Type": "application/json",
          "X-GitHub-Api-Version": "2022-11-28"
        }
      })
    );
  });

  it("throws API errors containing method, path, status, and response text", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      text: async () => "server failed"
    });

    const client = new GitHubRestClient("token", fetchImpl);

    await expect(
      client.readSpecContent("dosty-project/backend", "docs/foo.md", "abc123")
    ).rejects.toThrow(
      "GitHub API GET /repos/dosty-project/backend/contents/docs%2Ffoo.md?ref=abc123 failed with 500: server failed"
    );
  });
});
