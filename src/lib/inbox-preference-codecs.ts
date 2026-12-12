import { isActiveSortMode } from "../inbox-layout";
import type { ActiveSortMode } from "../inbox-layout";
import type { ShelfExpansionState } from "../ThreadInboxView";
import { pruneChildExpansion } from "./safe-storage";
import { readStorageRaw } from "./storage-codec";
import { STORAGE_KEYS } from "./storage-keys";
import type { PreferenceCodec } from "./use-persisted-preference";

export const projectScopeCodec: PreferenceCodec<string[]> = {
  storage: "session",
  fallback: () => [],
  decode: (stored) => {
    const value: unknown = JSON.parse(stored ?? "null");
    return Array.isArray(value) && value.every((id) => typeof id === "string" && id.trim().length > 0)
      ? [...new Set(value)]
      : null;
  },
  encode: JSON.stringify,
};

export const pinnedProjectsCodec: PreferenceCodec<string[]> = {
  ...projectScopeCodec,
  storage: "local",
};

export const projectOrderCodec: PreferenceCodec<string[]> = {
  ...projectScopeCodec,
  storage: "local",
};

export const environmentGroupingCodec: PreferenceCodec<boolean> = {
  fallback: () => false,
  decode: (stored) => (stored === "true" ? true : stored === "false" ? false : null),
  encode: String,
};

export const projectCollapseCodec: PreferenceCodec<Set<string>> = {
  fallback: () => new Set(),
  decode: (stored) => {
    if (!stored) return null;
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) ? new Set(parsed.filter((value): value is string => typeof value === "string")) : null;
  },
  encode: (value) => JSON.stringify([...value]),
};

export type ChildExpansion = "expanded" | "collapsed";

export const childExpansionCodec: PreferenceCodec<Map<string, ChildExpansion>> = {
  fallback: () => new Map(),
  decode: (stored) => {
    if (!stored) return null;
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) return null;
    // Legacy strings represent expanded parents. Explicit collapses are tagged.
    const entries = parsed.flatMap<[string, ChildExpansion]>((value: unknown) => {
      if (typeof value === "string") return [[value, "expanded"]];
      if (Array.isArray(value) && typeof value[0] === "string" && value[1] === "collapsed") {
        return [[value[0], "collapsed"]];
      }
      return [];
    });
    return new Map(pruneChildExpansion(entries));
  },
  encode: (value) => JSON.stringify([...value].map(([id, state]) => (state === "expanded" ? id : [id, state]))),
  prune: (value) => new Map(pruneChildExpansion([...value])),
};

const DEFAULT_SHELF_EXPANSION: ShelfExpansionState = {
  automations: false,
  pinned: true,
  working: true,
  inactive: false,
  parked: false,
  snoozed: false,
  settled: false,
};
export const shelfExpansionCodec: PreferenceCodec<ShelfExpansionState> = {
  fallback: () => DEFAULT_SHELF_EXPANSION,
  decode: (stored) => {
    if (!stored) return null;
    const parsed = JSON.parse(stored) as Partial<ShelfExpansionState>;
    return {
      automations: parsed.automations === true,
      pinned: parsed.pinned !== false,
      working: parsed.working !== false,
      inactive: parsed.inactive === true,
      parked: parsed.parked === true,
      snoozed: parsed.snoozed === true,
      settled: parsed.settled === true,
    };
  },
  encode: JSON.stringify,
};

export const activeSortCodec: PreferenceCodec<ActiveSortMode> = {
  fallback: () => "manual",
  decode: (stored) => {
    if (stored && isActiveSortMode(stored)) return stored;
    // Read-only migration from the fifth inbox preference. Never write this key.
    return readStorageRaw(STORAGE_KEYS.activeGrouping.key) === "true" ? "project" : "manual";
  },
  encode: (value) => value,
};
