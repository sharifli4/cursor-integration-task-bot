import { describe, expect, it } from "vitest";
import { loadConfigFromString } from "../src/config.js";

describe("loadConfigFromString", () => {
  it("parses a valid config", () => {
    const config = loadConfigFromString(`
watchedRepos:
  - dosty-project/backend
specPatterns:
  - docs/*-integration.md
routes:
  - sourceRepo: dosty-project/backend
    pathPattern: docs/*-integration.md
    targetRepo: dosty-project/mobile
    labels:
      - integration
`);

    expect(config.watchedRepos).toEqual(["dosty-project/backend"]);
    expect(config.routes[0]?.labels).toEqual(["integration"]);
  });

  it("rejects configs without routes", () => {
    expect(() =>
      loadConfigFromString(`
watchedRepos:
  - dosty-project/backend
specPatterns:
  - docs/*-integration.md
routes: []
`)
    ).toThrow("routes");
  });

  it("rejects unknown route keys", () => {
    expect(() =>
      loadConfigFromString(`
watchedRepos:
  - dosty-project/backend
specPatterns:
  - docs/*-integration.md
routes:
  - sourceRepos: dosty-project/backend
    targetRepo: dosty-project/mobile
`)
    ).toThrow("sourceRepos");
  });
});
