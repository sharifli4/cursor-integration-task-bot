import { describe, expect, it } from "vitest";
import { resolveRoute } from "../src/router.js";
import type { BotConfig } from "../src/types.js";

const config: BotConfig = {
  watchedRepos: ["dosty-project/backend"],
  specPatterns: ["docs/*-integration.md"],
  routes: [
    {
      sourceRepo: "dosty-project/backend",
      pathPattern: "docs/mobile-*-integration.md",
      targetRepo: "dosty-project/mobile",
      labels: ["mobile"]
    },
    {
      sourceRepo: "dosty-project/backend",
      targetRepo: "dosty-project/default-client",
      labels: ["default"]
    },
    {
      targetRepo: "dosty-project/global-client"
    }
  ]
};

describe("resolveRoute", () => {
  it("prefers source and path matches", () => {
    expect(resolveRoute(config, "dosty-project/backend", "docs/mobile-login-integration.md")).toEqual({
      targetRepo: "dosty-project/mobile",
      labels: ["mobile"],
      assignees: [],
      matchedBy: "source-and-path"
    });
  });

  it("falls back to source default", () => {
    expect(resolveRoute(config, "dosty-project/backend", "docs/web-login-integration.md")?.matchedBy).toBe(
      "source-default"
    );
  });

  it("falls back to global default", () => {
    expect(resolveRoute(config, "dosty-project/api", "docs/foo-integration.md")?.matchedBy).toBe("global-default");
  });
});
