import { describe, expect, it } from "vitest";
import { parseArgs, parsePullRequestContext } from "../src/cli.js";

describe("parseArgs", () => {
  it("parses config, event, and dry-run flags", () => {
    expect(
      parseArgs(["--config", "config.example.yaml", "--event", "fixtures/pr-event.json", "--dry-run"])
    ).toEqual({
      configPath: "config.example.yaml",
      eventPath: "fixtures/pr-event.json",
      dryRun: true
    });
  });

  it("requires config and event paths", () => {
    expect(() => parseArgs(["--dry-run"])).toThrow("Missing required arguments");
  });

  it("rejects flag tokens as config and event values", () => {
    expect(() => parseArgs(["--config", "--event", "fixtures/pr-event.json"])).toThrow(
      "Missing required arguments"
    );
    expect(() => parseArgs(["--config", "config.example.yaml", "--event", "--dry-run"])).toThrow(
      "Missing required arguments"
    );
  });
});

describe("parsePullRequestContext", () => {
  it("rejects malformed pull request event JSON", () => {
    expect(() =>
      parsePullRequestContext({
        sourceRepo: "dosty-project/backend",
        number: 123,
        title: "Add example integration spec",
        htmlUrl: "https://github.com/dosty-project/backend/pull/123",
        headSha: "abc123",
        changedFiles: [
          {
            path: "docs/example-integration.md",
            status: "unknown"
          }
        ]
      })
    ).toThrow("Invalid pull request event JSON");
  });
});
