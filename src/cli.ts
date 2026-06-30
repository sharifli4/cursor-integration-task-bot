import { readFile } from "node:fs/promises";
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

export function parseArgs(args: string[]): CliArgs {
  const configIndex = args.indexOf("--config");
  const eventIndex = args.indexOf("--event");
  const dryRun = args.includes("--dry-run");

  const configPath = configIndex >= 0 ? args[configIndex + 1] : undefined;
  const eventPath = eventIndex >= 0 ? args[eventIndex + 1] : undefined;

  if (!configPath || !eventPath) {
    throw new Error("Missing required arguments: --config <path> and --event <path>");
  }

  return { configPath, eventPath, dryRun };
}

async function readJson<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(path, "utf8")) as T;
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
  const pr = await readJson<PullRequestContext>(args.eventPath);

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
