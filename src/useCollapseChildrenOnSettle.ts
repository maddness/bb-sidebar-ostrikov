import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import type { ChildExpansion } from "./lib/inbox-preference-codecs";
import type { LifecycleApi } from "./useLifecycle";

/** A settle this close before the sidebar loaded still counts as new. */
const RECENT_SETTLE_MS = 60_000;

/**
 * Settling a parent folds its children, whether the user or an automatic rule
 * settled it. Children expanded again inside Settled stay expanded, including
 * across reloads: only a settle the sidebar sees happen collapses them.
 */
export function useCollapseChildrenOnSettle(
  settled: readonly PluginSidebarThread[],
  lifecycle: Pick<LifecycleApi, "settledAtFor">,
  setChildExpansionByParent: Dispatch<SetStateAction<Map<string, ChildExpansion>>>,
) {
  const startedAt = useRef(Date.now());
  const seen = useRef(new Map<string, number | null>());

  useEffect(() => {
    const collapse: string[] = [];
    for (const thread of settled) {
      const settledAt = lifecycle.settledAtFor(thread);
      const before = seen.current.get(thread.id);
      seen.current.set(thread.id, settledAt);
      if (settledAt === null || before === settledAt) continue;
      // First sight of a settled thread: only a settle from this session.
      if (before === undefined && settledAt < startedAt.current - RECENT_SETTLE_MS) continue;
      collapse.push(thread.id);
    }
    if (collapse.length === 0) return;
    setChildExpansionByParent((current) => {
      const expanded = collapse.filter((id) => current.get(id) === "expanded");
      if (expanded.length === 0) return current;
      const next = new Map(current);
      for (const id of expanded) next.delete(id);
      return next;
    });
  }, [settled, lifecycle, setChildExpansionByParent]);
}
