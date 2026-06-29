import { describe, expect, it } from "vitest";
import type { BotConfig, PullRequestContext } from "../src/types.js";

describe("types", () => {
  it("supports the minimum PR and config shape", () => {
    const pr: PullRequestContext = {
      sourceRepo: "dosty-project/backend",
      number: 123,
      title: "Add completed-period integration spec",
      htmlUrl: "https://github.com/dosty-project/backend/pull/123",
      headSha: "abc123",
      changedFiles: [
        {
          path: "docs/completed-period-integration.md",
          status: "added"
        }
      ]
    };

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

    expect(pr.changedFiles[0]?.path).toBe("docs/completed-period-integration.md");
    expect(config.routes[0]?.targetRepo).toBe("dosty-project/mobile");
  });
});
