import { describe, expect, it } from "vitest";
import { arcanumReviewBadge, arcanumWorktreeBranch } from "./arcanum-reviews";

describe("Arcanum review badges", () => {
  it("identifies the remote branch from an Arc worktree even after unmount", () => {
    expect(arcanumWorktreeBranch("/home/dev/arcadia-wt/users/dev/TASK-42/taxi/backend")).toBe("users/dev/TASK-42");
    expect(arcanumWorktreeBranch("/home/dev/arcadia/taxi/backend")).toBeNull();
  });

  it("gives a merge priority over ship and ignores discarded reviews", () => {
    const approvers = [{ uid: "reviewer" }];
    expect(arcanumReviewBadge({ status: "merged", approvers })).toBe("MRGD");
    expect(arcanumReviewBadge({ status: "open", approvers })).toBe("LGTM");
    expect(arcanumReviewBadge({ status: "open", approvers: [] })).toBeNull();
    expect(arcanumReviewBadge({ status: "discarded", approvers })).toBeNull();
  });
});
