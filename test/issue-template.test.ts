import { describe, expect, it } from "vitest";
import {
  makeIssueDraft,
  makeSpecRemovedComment,
  makeSpecUpdatedComment
} from "../src/issue-template.js";
import type { IntegrationSpec, ResolvedRoute } from "../src/types.js";

const spec: IntegrationSpec = {
  sourceRepo: "dosty-project/backend",
  prNumber: 123,
  prTitle: "Add support logging spec",
  prUrl: "https://github.com/dosty-project/backend/pull/123",
  headSha: "abc123",
  path: "docs/support-ticket-logging-mobile-integration.md",
  status: "modified",
  content: "# Support Ticket Logging\n\nContract body."
};

const route: ResolvedRoute = {
  targetRepo: "dosty-project/mobile",
  labels: ["integration"],
  assignees: [],
  matchedBy: "source-and-path"
};

describe("makeIssueDraft", () => {
  it("embeds source metadata, marker, and full spec", () => {
    const draft = makeIssueDraft(spec, route);

    expect(draft.title).toBe(
      "Integration: Support Ticket Logging from dosty-project/backend#123"
    );
    expect(draft.marker).toBe(
      '<!-- cursor-integration-task sourceRepo="dosty-project/backend" pr="123" specPath="docs/support-ticket-logging-mobile-integration.md" -->'
    );
    expect(draft.body).toContain(draft.marker);
    expect(draft.body).toContain(spec.prUrl);
    expect(draft.body).toContain(
      "https://github.com/dosty-project/backend/blob/abc123/docs/support-ticket-logging-mobile-integration.md"
    );
    expect(draft.body).toContain(spec.headSha);
    expect(draft.body).toContain(spec.content);
    expect(draft.labels).toEqual(["integration"]);
  });
});

describe("makeSpecUpdatedComment", () => {
  it("mentions the source SHA and path", () => {
    const comment = makeSpecUpdatedComment(spec);

    expect(comment).toContain("abc123");
    expect(comment).toContain("docs/support-ticket-logging-mobile-integration.md");
    expect(comment).toContain("was updated");
    expect(comment).toContain("dosty-project/backend#123");
  });
});

describe("makeSpecRemovedComment", () => {
  it("mentions the removed path and manual closure behavior", () => {
    const comment = makeSpecRemovedComment(spec);

    expect(comment).toContain("docs/support-ticket-logging-mobile-integration.md");
    expect(comment).toContain("is no longer present");
    expect(comment).toContain("not closed automatically");
  });
});
