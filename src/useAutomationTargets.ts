import { useRealtime, useRpc, type PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { useEffect, useMemo, useState } from "react";
import type { bbSidebarRpcContract } from "./contract";
import { automationSpawnIds } from "./inbox";
import { sameOrder } from "./inbox-layout";
import { SIDEBAR_SETTINGS_CHANNEL } from "./realtime-channels";

// Recheck the schedule when a new automation thread arrives, on the sidebar
// minute clock and when a hidden tab returns. A previous browser session
// cannot confirm that a schedule is still enabled.
export function useAutomationTargets(candidates: readonly PluginSidebarThread[], now: number) {
  const rpc = useRpc<typeof bbSidebarRpcContract>();
  const [ids, setIds] = useState<readonly string[]>([]);
  const [revision, setRevision] = useState(0);
  useRealtime(SIDEBAR_SETTINGS_CHANNEL, () => setRevision((value) => value + 1));
  const enabled = candidates.length > 0;
  const spawnKey = automationSpawnIds(candidates).join("\n");
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let pending = false;
    const refresh = async () => {
      if (pending || document.visibilityState === "hidden") return;
      pending = true;
      try {
        const next = await rpc.call("listAutomationTargets", {
          spawnedThreadIds: spawnKey ? spawnKey.split("\n") : [],
        });
        if (!cancelled) setIds((current) => (sameOrder(current, next) ? current : next));
      } catch {
        // Keep the last known targets through a transient plugin reload.
      } finally {
        pending = false;
      }
    };
    void refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [enabled, now, revision, rpc, spawnKey]);
  return useMemo(() => new Set(ids), [ids]);
}
