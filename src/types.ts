export type ChangedFileStatus = "added" | "modified" | "removed" | "renamed";

export interface ChangedFile {
  path: string;
  previousPath?: string;
  status: ChangedFileStatus;
}

export interface PullRequestContext {
  sourceRepo: string;
  number: number;
  title: string;
  htmlUrl: string;
  headSha: string;
  changedFiles: ChangedFile[];
}

export interface RouteConfig {
  sourceRepo?: string;
  pathPattern?: string;
  targetRepo: string;
  labels?: string[];
  assignees?: string[];
}

export interface BotConfig {
  watchedRepos: string[];
  specPatterns: string[];
  routes: RouteConfig[];
}

export interface IntegrationSpec {
  sourceRepo: string;
  prNumber: number;
  prTitle: string;
  prUrl: string;
  headSha: string;
  path: string;
  status: ChangedFileStatus;
  content: string;
}

export interface ResolvedRoute {
  targetRepo: string;
  labels: string[];
  assignees: string[];
  matchedBy: "source-and-path" | "source-default" | "global-default";
}

export interface IssueDraft {
  title: string;
  body: string;
  marker: string;
  labels: string[];
  assignees: string[];
}

export interface GitHubIssue {
  number: number;
  htmlUrl: string;
  title: string;
  body: string;
  state: "open" | "closed";
}

export interface SourcePrComment {
  body: string;
}

export interface GitHubClient {
  readSpecContent(repo: string, path: string, ref: string): Promise<string>;
  findIssueByMarker(repo: string, marker: string): Promise<GitHubIssue | null>;
  findPullRequestCommentByMarker(repo: string, prNumber: number, marker: string): Promise<boolean>;
  createIssue(repo: string, draft: IssueDraft): Promise<GitHubIssue>;
  updateIssue(repo: string, issueNumber: number, draft: IssueDraft): Promise<GitHubIssue>;
  commentOnIssue(repo: string, issueNumber: number, body: string): Promise<void>;
  commentOnPullRequest(repo: string, prNumber: number, body: string): Promise<void>;
}

export interface SyncResult {
  createdIssues: GitHubIssue[];
  updatedIssues: GitHubIssue[];
  sourceComments: SourcePrComment[];
  skippedSpecs: IntegrationSpec[];
}
