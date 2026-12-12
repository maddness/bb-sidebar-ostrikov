import { STORAGE_KEYS } from "./lib/storage-keys";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { isThreadWorking } from "./lifecycle";
import { readStoredValue, writeStoredValue } from "./lib/storage-codec";
import type { StorageCodec } from "./lib/storage-codec";
import { relativeTimeLabel } from "./relative-time";

/** Start of the current uninterrupted run. BB can keep an active runtime
 * while it waits for an answer, so that wait must also stop the clock. */
export type WorkingSince = ReadonlyMap<string, number>;

const WORKING_SINCE_STORAGE_KEY = STORAGE_KEYS.workingSince.key;

export function clockPaused(thread: PluginSidebarThread) {
  return (
    thread.hasPendingInteraction ||
    thread.indicator === "waiting-for-input" ||
    thread.indicator === "unread-error" ||
    thread.status === "error" ||
    thread.queuedWork === "failed"
  );
}

export const EMPTY_WORKING_SINCE: WorkingSince = new Map();

/**
 * Stamp threads that started working, clear ones that stopped or left the
 * list. Returns `previous` itself when nothing changed so callers can skip a
 * render.
 */
export function reconcileWorkingSince(
  previous: WorkingSince,
  threads: readonly PluginSidebarThread[],
  now: number,
  paused: ReadonlySet<string> = new Set(),
): WorkingSince {
  const next = new Map<string, number>();
  let changed = false;
  for (const thread of threads) {
    if (!isThreadWorking(thread) || clockPaused(thread)) continue;
    const existing = previous.get(thread.id);
    // A newer active transition supersedes a cached run even if a closed
    // sidebar missed the idle state. Streaming and edits only change updatedAt.
    const transition = thread.status === "active" ? thread.experimental_statusChangedAt : 0;
    const hostStart = transition > 0 && transition <= now ? transition : 0;
    const start = paused.has(thread.id) ? now : Math.max(hostStart, existing ?? 0) || now;
    if (existing !== start) changed = true;
    next.set(thread.id, start);
  }
  if (next.size !== previous.size) changed = true;
  return changed ? next : previous;
}

/**
 * "Working · 5m" once a minute has passed; bare "Working" before that.
 *
 * Reuses the age buckets so a duration and an age read alike. Under a minute
 * the age label says "now", which is the wrong word after a status, so the
 * duration is left off instead.
 */
export function statusWithDuration(label: string, startedAt: number | undefined, now: number): string {
  if (startedAt === undefined) return label;
  const elapsed = relativeTimeLabel(startedAt, now);
  return elapsed === "now" ? label : `${label} · ${elapsed}`;
}

const workingSinceCodec: StorageCodec<WorkingSince> = {
  decode: (stored) => {
    if (stored === null) return null;
    const parsed: unknown = JSON.parse(stored);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const map = new Map<string, number>();
    for (const [id, startedAt] of Object.entries(parsed)) {
      if (typeof startedAt === "number" && startedAt > 0 && startedAt <= Date.now()) map.set(id, startedAt);
    }
    return map;
  },
  encode: (value) => JSON.stringify(Object.fromEntries(value)),
};

export function readWorkingSince(): WorkingSince {
  return readStoredValue(WORKING_SINCE_STORAGE_KEY, workingSinceCodec) ?? EMPTY_WORKING_SINCE;
}

export function writeWorkingSince(workingSince: WorkingSince): void {
  writeStoredValue(WORKING_SINCE_STORAGE_KEY, workingSinceCodec, workingSince);
}
