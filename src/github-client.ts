import type { GitHubClient, GitHubIssue, IssueDraft } from "./types.js";

interface GitHubIssueResponse {
  number: number;
  html_url: string;
  title: string;
  body: string | null;
  state: string;
}

interface GitHubSearchIssuesResponse {
  items: GitHubIssueResponse[];
}

interface GitHubContentResponse {
  content: string;
  encoding: string;
}

interface GitHubCommentResponse {
  body: string | null;
}

export class GitHubRestClient implements GitHubClient {
  constructor(
    private readonly token: string,
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  async readSpecContent(repo: string, path: string, ref: string): Promise<string> {
    const response = await this.request<GitHubContentResponse>(
      "GET",
      `/repos/${repo}/contents/${encodeURIComponent(path)}?ref=${encodeURIComponent(ref)}`
    );

    if (response.encoding !== "base64") {
      throw new Error(`Unsupported GitHub content encoding: ${response.encoding}`);
    }

    return Buffer.from(response.content, "base64").toString("utf8");
  }

  async findIssueByMarker(repo: string, marker: string): Promise<GitHubIssue | null> {
    const query = encodeURIComponent(`${marker} repo:${repo} type:issue`);
    const response = await this.request<GitHubSearchIssuesResponse>(
      "GET",
      `/search/issues?q=${query}`
    );
    const issue = response.items.find((candidate) => candidate.body?.includes(marker));

    return issue ? this.mapIssue(issue) : null;
  }

  async findPullRequestCommentByMarker(
    repo: string,
    prNumber: number,
    marker: string
  ): Promise<boolean> {
    const perPage = 100;

    for (let page = 1; ; page += 1) {
      const comments = await this.request<GitHubCommentResponse[]>(
        "GET",
        `/repos/${repo}/issues/${prNumber}/comments?per_page=${perPage}&page=${page}`
      );

      if (comments.some((comment) => comment.body?.includes(marker))) {
        return true;
      }

      if (comments.length < perPage) {
        return false;
      }
    }
  }

  async createIssue(repo: string, draft: IssueDraft): Promise<GitHubIssue> {
    const issue = await this.request<GitHubIssueResponse>(
      "POST",
      `/repos/${repo}/issues`,
      this.issuePayload(draft)
    );

    return this.mapIssue(issue);
  }

  async updateIssue(repo: string, issueNumber: number, draft: IssueDraft): Promise<GitHubIssue> {
    const issue = await this.request<GitHubIssueResponse>(
      "PATCH",
      `/repos/${repo}/issues/${issueNumber}`,
      {
        title: draft.title,
        body: draft.body
      }
    );

    return this.mapIssue(issue);
  }

  async commentOnIssue(repo: string, issueNumber: number, body: string): Promise<void> {
    await this.request<unknown>("POST", `/repos/${repo}/issues/${issueNumber}/comments`, { body });
  }

  async commentOnPullRequest(repo: string, prNumber: number, body: string): Promise<void> {
    await this.commentOnIssue(repo, prNumber, body);
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await this.fetchImpl(`https://api.github.com${path}`, {
      method,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": "2022-11-28"
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });

    if (!response.ok) {
      const responseText = await response.text();
      throw new Error(
        `GitHub API ${method} ${path} failed with ${response.status}: ${responseText}`
      );
    }

    return (await response.json()) as T;
  }

  private issuePayload(draft: IssueDraft): Pick<IssueDraft, "title" | "body" | "labels" | "assignees"> {
    return {
      title: draft.title,
      body: draft.body,
      labels: draft.labels,
      assignees: draft.assignees
    };
  }

  private mapIssue(issue: GitHubIssueResponse): GitHubIssue {
    return {
      number: issue.number,
      htmlUrl: issue.html_url,
      title: issue.title,
      body: issue.body ?? "",
      state: issue.state === "closed" ? "closed" : "open"
    };
  }
}
