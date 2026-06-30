import { describe, expect, it } from "vitest";
import { detectSpecFiles, makeSpecKey } from "../src/spec-detector.js";
import type { ChangedFile } from "../src/types.js";

describe("detectSpecFiles", () => {
  it("returns changed Markdown specs matching configured patterns", () => {
    const changedFiles: ChangedFile[] = [
      { path: "docs/foo-integration.md", status: "added" },
      { path: "docs/foo-api-spec.md", status: "modified" },
      { path: "src/app.ts", status: "modified" }
    ];

    expect(detectSpecFiles(changedFiles, ["docs/*-integration.md"])).toEqual([
      { path: "docs/foo-integration.md", status: "added" }
    ]);
  });

  it("keeps removed matching specs so sync can notify existing issues", () => {
    const changedFiles: ChangedFile[] = [
      { path: "docs/old-integration.md", status: "removed" }
    ];

    expect(detectSpecFiles(changedFiles, ["docs/*-integration.md"])).toHaveLength(1);
  });

  it("expands renamed specs when old and new paths match configured patterns", () => {
    const changedFiles: ChangedFile[] = [
      {
        path: "docs/new-integration.md",
        previousPath: "docs/old-integration.md",
        status: "renamed"
      }
    ];

    expect(detectSpecFiles(changedFiles, ["docs/*-integration.md"])).toEqual([
      { path: "docs/old-integration.md", status: "removed" },
      {
        path: "docs/new-integration.md",
        previousPath: "docs/old-integration.md",
        status: "renamed"
      }
    ]);
  });

  it("keeps renamed specs when only the new path matches configured patterns", () => {
    const changedFiles: ChangedFile[] = [
      {
        path: "docs/new-integration.md",
        previousPath: "docs/old-api.md",
        status: "renamed"
      }
    ];

    expect(detectSpecFiles(changedFiles, ["docs/*-integration.md"])).toEqual([
      {
        path: "docs/new-integration.md",
        previousPath: "docs/old-api.md",
        status: "renamed"
      }
    ]);
  });
});

describe("makeSpecKey", () => {
  it("builds a stable source repo, PR, and path key", () => {
    expect(makeSpecKey("dosty-project/backend", 123, "docs/foo-integration.md")).toBe(
      "dosty-project/backend#123:docs/foo-integration.md"
    );
  });
});
