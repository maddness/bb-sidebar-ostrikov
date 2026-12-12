import { createHash } from "node:crypto";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { resolveRowShelf } from "./lifecycle";
import type { createServerLifecycle } from "./server-lifecycle";
import { runThreadTasks } from "./thread-tasks";
import { createProgressAI } from "./server-progress-ai";
import { progressInput } from "./progress-summary";

type Lifecycle = ReturnType<typeof createServerLifecycle>;
type Entry = { key: string; minute: number; digest?: string; replyAt: number | null; value: Promise<string | null> };

export function createProgressReader(bb: BbPluginApi, lifecycle: Lifecycle, aiEnabled: () => boolean) {
  const controller = new AbortController();
  const complete = createProgressAI(bb, controller.signal);
  const started = Date.now();
  const cache = new Map<string, Entry>();
  bb.onDispose(() => {
    controller.abort();
    cache.clear();
  });
  bb.events.on("thread.deleted", ({ thread }) => {
    cache.delete(thread.id);
  });

  return async ({ threadIds }: { threadIds: string[] }) => {
    const threads = await bb.sdk.threads.list({
      threadIds,
      archived: false,
      includeHidden: false,
      limit: threadIds.length,
    });
    const rows = new Map(threads.map((t) => [t.id, t]));
    const useAI = aiEnabled();
    const minute = Math.floor(Date.now() / 60_000);
    const reads = new Map<string, Entry>();
    const jobs = new Map<
      string,
      { entry: Entry; previous?: Entry; running: boolean; resolve: (line: string | null) => void }
    >();
    for (const id of new Set(threadIds)) {
      const row = rows.get(id);
      if (!row || row.deletedAt !== null || row.archivedAt !== null || row.visibility !== "visible") continue;
      const signals = lifecycle.threadSignals(row);
      if (resolveRowShelf(lifecycle.readOne(id) ?? undefined, signals, Date.now(), row.pinnedAt !== null) !== "active")
        continue;
      const running = signals.isWorking && !row.hasPendingInteraction;
      const key = [row.status, row.statusChangedAt, running, row.hasPendingInteraction, row.queuedWork, useAI].join(
        "/",
      );
      const previous = cache.get(id);
      if (previous?.key === key && (!running || previous.minute === minute)) {
        reads.set(id, previous);
        continue;
      }
      // Reserve the whole read (including completion) before doing any I/O.
      // A second browser that opens this row joins the same promise.
      let resolve!: (line: string | null) => void;
      const entry: Entry = {
        key,
        minute,
        replyAt: null,
        value: new Promise((done) => {
          resolve = done;
        }),
      };
      cache.delete(id);
      cache.set(id, entry);
      if (cache.size > 500) cache.delete(cache.keys().next().value!);
      reads.set(id, entry);
      jobs.set(id, { entry, previous, running, resolve });
    }
    const batch: { text: string; running: boolean; fallback: string | null; resolve: (s: string | null) => void }[] =
      [];
    await runThreadTasks([...jobs.keys()], async (id) => {
      const { entry, previous, running, resolve } = jobs.get(id)!;
      try {
        const events = await bb.sdk.threads.events.list({
          threadId: id,
          order: "desc",
          limit: "16",
          types: ["turn/started", "turn/completed", "item/completed", "item/started", "system/interaction/lifecycle"],
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]),
        });
        // The list timestamp also advances on edits. Reuse this descending
        // event page for the agent's last reply or outstanding question.
        const row = rows.get(id)!;
        const reply = events.find((event) => {
          if (event.type === "system/interaction/lifecycle") {
            return row.hasPendingInteraction && event.data.interaction.status === "pending";
          }
          return (
            event.type === "item/completed" &&
            event.data.item.type === "agentMessage" &&
            !event.data.item.parentToolCallId &&
            event.data.item.text.trim().length > 0
          );
        });
        entry.replyAt = reply?.createdAt ?? null;
        if (
          row.hasPendingInteraction ||
          row.status === "error" ||
          row.queuedWork === "failed" ||
          (!running && row.queuedWork === "waiting")
        )
          return resolve(null);
        const { text, fallback } = progressInput(events, running);
        if (!useAI || !text || cache.get(id) !== entry || (!running && !previous && row.statusChangedAt < started))
          return resolve(fallback);
        const digest = createHash("sha256").update(text).digest("hex");
        entry.digest = digest;
        if (previous?.key === entry.key && previous.digest === digest) return resolve(await previous.value);
        batch.push({ text, running, fallback, resolve });
      } catch {
        if (cache.get(id) === entry) cache.delete(id);
        resolve(null);
      }
    });
    for (let i = 0; i < batch.length; i += 16) {
      const group = batch.slice(i, i + 16);
      const lines = aiEnabled() ? await complete(group).catch(() => []) : [];
      group.forEach(({ fallback, resolve }, j) => resolve(lines[j] ?? fallback));
    }
    return Object.fromEntries(
      await Promise.all(
        [...reads].map(async ([id, entry]) => [id, { line: await entry.value, replyAt: entry.replyAt }] as const),
      ),
    );
  };
}
