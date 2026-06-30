import { readFile } from "node:fs/promises";
import { z } from "zod";
import { loadConfig } from "./config.js";
import { DryRunGitHubClient } from "./dry-run-client.js";
import { GitHubRestClient } from "./github-client.js";
import { syncIntegrationTasks } from "./sync.js";
import type { PullRequestContext } from "./types.js";

export interface CliArgs {
  configPath: string;
  eventPath: string;
  dryRun: boolean;
}

const pullRequestContextSchema = z.object({
  sourceRepo: z.string().min(1),
  number: z.number(),
  title: z.string(),
  htmlUrl: z.string(),
  headSha: z.string(),
  changedFiles: z.array(
    z.object({
      path: z.string().min(1),
      previousPath: z.string().min(1).optional(),
      status: z.enum(["added", "modified", "removed", "renamed"])
    }).strict()
  )
}).strict();

function getFlagValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  const value = index >= 0 ? args[index + 1] : undefined;

  return value && !value.startsWith("--") ? value : undefined;
}

export function parseArgs(args: string[]): CliArgs {
  const dryRun = args.includes("--dry-run");

  const configPath = getFlagValue(args, "--config");
  const eventPath = getFlagValue(args, "--event");

  if (!configPath || !eventPath) {
    throw new Error("Missing required arguments: --config <path> and --event <path>");
  }

  return { configPath, eventPath, dryRun };
}

export function parsePullRequestContext(value: unknown): PullRequestContext {
  const parsed = pullRequestContextSchema.safeParse(value);

  if (!parsed.success) {
    throw new Error("Invalid pull request event JSON");
  }

  return parsed.data;
}

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, "utf8")) as unknown;
}

function makeDryRunContents(pr: PullRequestContext): Record<string, string> {
  return Object.fromEntries(
    pr.changedFiles
      .filter((file) => file.status !== "removed")
      .map((file) => [
        `${pr.sourceRepo}:${file.path}@${pr.headSha}`,
        "# Example Integration\n\nDry-run integration contract."
      ])
  );
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  const args = parseArgs(argv);
  const config = await loadConfig(args.configPath);
  const pr = parsePullRequestContext(await readJson(args.eventPath));

  const client = args.dryRun
    ? new DryRunGitHubClient(makeDryRunContents(pr))
    : new GitHubRestClient(process.env.GITHUB_TOKEN ?? "");

  if (!args.dryRun && !process.env.GITHUB_TOKEN) {
    throw new Error("GITHUB_TOKEN is required unless --dry-run is used");
  }

  const result = await syncIntegrationTasks(config, pr, client);
  console.log(
    JSON.stringify(
      {
        created: result.createdIssues.length,
        updated: result.updatedIssues.length,
        sourceComments: result.sourceComments.length,
        skipped: result.skippedSpecs.length
      },
      null,
      2
    )
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
