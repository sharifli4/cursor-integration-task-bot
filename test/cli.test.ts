import { describe, expect, it } from "vitest";
import { parseArgs } from "../src/cli.js";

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
});
