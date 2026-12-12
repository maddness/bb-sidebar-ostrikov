import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";

// The overview also includes prompts, script settings and broken records.
// Parse each entry independently and keep only enabled recurring agent jobs.
const recurringAgent = z.object({
  automation: z.object({
    id: z.string().min(1),
    projectId: z.string().min(1),
    enabled: z.literal(true),
    trigger: z.object({ triggerType: z.literal("schedule") }),
    execution: z.object({ mode: z.literal("agent"), targetThreadId: z.string().min(1).nullish() }),
    lastRunThreadId: z.string().min(1).nullish(),
  }),
});

const runPage = z.object({
  runs: z.array(z.object({ threadId: z.string().nullable() })),
  nextCursor: z.string().nullable(),
});

export async function listAutomationTargets(bb: BbPluginApi, excludedIds: string[], spawnedThreadIds: string[] = []) {
  const signal = AbortSignal.timeout(5_000);
  const { automations } = await bb.sdk.plugins.callRpc({
    pluginId: "automations",
    method: "automations_overview",
    input: null,
    outputSchema: z.object({ automations: z.array(z.unknown()) }),
    signal,
  });
  const targets = new Set<string>();
  const pending = new Set(spawnedThreadIds);
  for (const id of excludedIds) pending.delete(id);
  const spawners = [];
  for (const entry of automations) {
    const result = recurringAgent.safeParse(entry);
    if (!result.success) continue;
    const { id, projectId, execution, lastRunThreadId } = result.data.automation;
    if (execution.targetThreadId) {
      targets.add(execution.targetThreadId);
    } else {
      if (lastRunThreadId && pending.delete(lastRunThreadId)) targets.add(lastRunThreadId);
      spawners.push({ projectId, automationId: id });
    }
  }

  // A new-thread schedule only exposes its latest run in the overview.
  // Consult history only for live, unpinned spawned rows still unaccounted for.
  for (const id of targets) pending.delete(id);
  for (const job of spawners) {
    let cursor: string | null = null;
    while (pending.size && !signal.aborted) {
      const page: z.infer<typeof runPage> | null = await bb.sdk.plugins
        .callRpc({
          pluginId: "automations",
          method: "automations_runs",
          input: cursor ? { ...job, limit: 200, cursor } : { ...job, limit: 200 },
          outputSchema: runPage,
          signal,
        })
        .catch(() => null);
      if (!page) break;
      for (const { threadId } of page.runs) {
        if (threadId && pending.delete(threadId)) targets.add(threadId);
      }
      if (!page.nextCursor || page.nextCursor === cursor) break;
      cursor = page.nextCursor;
    }
  }
  for (const id of excludedIds) targets.delete(id);
  return [...targets].sort();
}
