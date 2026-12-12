import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { arcanumWorktreeBranch, type ReviewBadge } from "./arcanum-reviews";
import { portScanContract } from "./port-scan-contract";

export function createArcanumReviews(bb: BbPluginApi) {
  const host = bb.hosts.experimental_client({ contract: portScanContract });
  const controller = new AbortController();
  bb.onDispose(() => controller.abort());

  return async ({ keys }: { keys: string[] }): Promise<Record<string, ReviewBadge | null>> => {
    const groups = new Map<string, Map<string, string>>();
    const badges: Record<string, ReviewBadge | null> = Object.fromEntries(keys.map((key) => [key, null]));
    await Promise.all(
      keys.map(async (environmentId) => {
        const environment = await bb.sdk.environments
          .get({ environmentId, signal: controller.signal })
          .catch(() => null);
        const branch = arcanumWorktreeBranch(environment?.path);
        if (!environment || !branch) return;
        const group = groups.get(environment.hostId) ?? new Map<string, string>();
        group.set(environmentId, branch);
        groups.set(environment.hostId, group);
      }),
    );
    await Promise.all(
      [...groups].map(async ([hostId, environments]) => {
        try {
          const reviews = await host.call(
            "arcanumReviews",
            { branches: [...new Set(environments.values())] },
            { hostId, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(45_000)]) },
          );
          for (const [environmentId, branch] of environments) badges[environmentId] = reviews[branch] ?? null;
        } catch {
          controller.signal.throwIfAborted();
          // The host may be offline or may not have the Arcanum CLI yet.
        }
      }),
    );
    return badges;
  };
}
