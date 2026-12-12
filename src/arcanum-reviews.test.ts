import { describe, expect, it } from "vitest";
import { arcanumReviewBadge, arcanumWorktreeBranch } from "./arcanum-reviews";

describe("Arcanum review badges", () => {
  it("identifies the remote branch from an Arc worktree even after unmount", () => {
    expect(arcanumWorktreeBranch("/home/dev/arcadia-wt/users/dev/TASK-42/taxi/backend")).toBe("users/dev/TASK-42");
    expect(arcanumWorktreeBranch("/home/dev/arcadia/taxi/backend")).toBeNull();
  });

  it("shows a created PR until approval and gives a merge priority over approval", () => {
    const approvers = [{ uid: "reviewer" }];
    expect(arcanumReviewBadge({ status: "open" })).toBe("PR");
    expect(arcanumReviewBadge({ status: "open", approvers: [] })).toBe("PR");
    expect(arcanumReviewBadge({ status: "open", approvers })).toBe("LGTM");
    expect(arcanumReviewBadge({ status: "merged", approvers })).toBe("MRGD");
  });

  it("ignores discarded and unknown reviews", () => {
    expect(arcanumReviewBadge({ status: "discarded", approvers: [{ uid: "reviewer" }] })).toBeNull();
    expect(arcanumReviewBadge({})).toBeNull();
  });
});
