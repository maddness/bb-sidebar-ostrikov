export type ReviewBadge = "LGTM" | "MRGD";

export function arcanumWorktreeBranch(path: string | null | undefined): string | null {
  return path?.match(/\/arcadia-wt\/(users\/[\w.-]+\/[\w.-]+)(?:\/|$)/)?.[1] ?? null;
}

export function arcanumReviewBadge(review: { status?: unknown; approvers?: unknown }): ReviewBadge | null {
  if (review.status === "merged") return "MRGD";
  if (review.status === "open" && Array.isArray(review.approvers) && review.approvers.length > 0) return "LGTM";
  return null;
}
