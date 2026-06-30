import type { GitHubClient, GitHubIssue, IssueDraft } from "./types.js";

export class DryRunGitHubClient implements GitHubClient {
  private readonly contents: Record<string, string>;
  private readonly issuesByRepo = new Map<string, GitHubIssue[]>();
  public readonly prComments: Array<{ repo: string; prNumber: number; body: string }> = [];
  public readonly issueComments: Array<{ repo: string; issueNumber: number; body: string }> = [];

  constructor(contents: Record<string, string>) {
    this.contents = contents;
  }

  async readSpecContent(repo: string, path: string, ref: string): Promise<string> {
    const key = `${repo}:${path}@${ref}`;
    const content = this.contents[key];

    if (content === undefined) {
      throw new Error(`No dry-run content for ${key}`);
    }

    return content;
  }

  async findIssueByMarker(repo: string, marker: string): Promise<GitHubIssue | null> {
    return this.issuesByRepo.get(repo)?.find((issue) => issue.body.includes(marker)) ?? null;
  }

  async findPullRequestCommentByMarker(
    repo: string,
    prNumber: number,
    marker: string
  ): Promise<boolean> {
    return this.prComments.some(
      (comment) =>
        comment.repo === repo &&
        comment.prNumber === prNumber &&
        comment.body.includes(marker)
    );
  }

  async createIssue(repo: string, draft: IssueDraft): Promise<GitHubIssue> {
    const issues = this.issuesByRepo.get(repo) ?? [];
    const issue: GitHubIssue = {
      number: issues.length + 1,
      htmlUrl: `https://github.com/${repo}/issues/${issues.length + 1}`,
      title: draft.title,
      body: draft.body,
      state: "open"
    };

    this.issuesByRepo.set(repo, [...issues, issue]);
    return issue;
  }

  async updateIssue(repo: string, issueNumber: number, draft: IssueDraft): Promise<GitHubIssue> {
    const issues = this.issuesByRepo.get(repo) ?? [];
    const issue = issues.find((candidate) => candidate.number === issueNumber);

    if (!issue) {
      throw new Error(`Issue ${repo}#${issueNumber} not found`);
    }

    issue.title = draft.title;
    issue.body = draft.body;
    return issue;
  }

  async commentOnIssue(repo: string, issueNumber: number, body: string): Promise<void> {
    this.issueComments.push({ repo, issueNumber, body });
  }

  async commentOnPullRequest(repo: string, prNumber: number, body: string): Promise<void> {
    this.prComments.push({ repo, prNumber, body });
  }
}
