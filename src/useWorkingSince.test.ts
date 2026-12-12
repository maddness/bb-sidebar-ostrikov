// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { STORAGE_KEYS } from "./lib/storage-keys";
import { idleSidebarThreadFields } from "./test-fixtures";
import { useWorkingSince } from "./useWorkingSince";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const STARTED = 1_000_000_000;

function working(id: string): PluginSidebarThread {
  return {
    ...idleSidebarThreadFields,
    id,
    projectId: "proj_1",
    title: id,
    titleFallback: null,
    parentThreadId: null,
    sectionId: null,
    originKind: null,
    originPluginId: null,
    providerId: "codex",
    hasPendingInteraction: false,
    activity: { workflows: 0, backgroundAgents: 0, backgroundCommands: 0, planMode: 0 },
    indicator: "runtime",
    indicatorLabel: null,
    isUnread: false,
    isPinned: false,
    isArchived: false,
    environment: null,
    host: null,
    createdAt: STARTED,
    updatedAt: STARTED,
    lastReadAt: null,
    latestAttentionAt: STARTED,
  };
}

type Props = { threads: readonly PluginSidebarThread[]; status: "error" | "loading" | "ready" };

it("keeps saved stamps while the list loads or fails, and reconciles once it is ready", () => {
  localStorage.setItem(STORAGE_KEYS.workingSince.key, JSON.stringify({ a: STARTED, gone: STARTED }));
  const hook = renderHook(({ threads, status }: Props) => useWorkingSince(threads, status), {
    initialProps: { threads: [], status: "loading" },
  });
  expect(hook.result.current.get("a")).toBe(STARTED);
  hook.rerender({ threads: [], status: "error" });
  expect(hook.result.current.get("a")).toBe(STARTED);
  hook.rerender({ threads: [working("a")], status: "ready" });
  expect(hook.result.current.get("a")).toBe(STARTED);
  expect(hook.result.current.has("gone")).toBe(false);
  expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.workingSince.key)!)).toEqual({ a: STARTED });
});

it("starts from BB's current run when the sidebar missed the idle transition", () => {
  localStorage.setItem(STORAGE_KEYS.workingSince.key, JSON.stringify({ a: STARTED }));
  const current = STARTED + 360000;
  const threads = ["a", "b"].map((id) => ({
    ...working(id),
    status: "active" as const,
    experimental_statusChangedAt: current,
  }));
  const hook = renderHook(() => useWorkingSince(threads, "ready"));
  expect(hook.result.current.get("a")).toBe(current);
  expect(hook.result.current.get("b")).toBe(current);
});

it.each(["pending", "waiting-for-input"])("resets on a reply to %s even within the same active turn", (kind) => {
  const active: PluginSidebarThread = { ...working("a"), status: "active", experimental_statusChangedAt: STARTED };
  const hook = renderHook((item: PluginSidebarThread) => useWorkingSince([item], "ready"), { initialProps: active });
  expect(hook.result.current.get("a")).toBe(STARTED);
  hook.rerender({ ...active, updatedAt: STARTED + 180000 });
  expect(hook.result.current.get("a")).toBe(STARTED);
  hook.rerender({
    ...active,
    hasPendingInteraction: kind === "pending",
    indicator: kind === "pending" ? "runtime" : "waiting-for-input",
  });
  expect(hook.result.current.has("a")).toBe(false);
  const resumed = Date.now();
  hook.rerender(active);
  const fresh = hook.result.current.get("a")!;
  expect(fresh).toBeGreaterThanOrEqual(resumed);
  hook.rerender({ ...active, updatedAt: fresh + 120000 });
  expect(hook.result.current.get("a")).toBe(fresh);
  hook.unmount();
  expect(renderHook(() => useWorkingSince([active], "ready")).result.current.get("a")).toBe(fresh);
});

it("ignores invalid and future start times in the browser cache", () => {
  localStorage.setItem(STORAGE_KEYS.workingSince.key, JSON.stringify({ a: 1e30, b: -1, c: STARTED }));
  const hook = renderHook(() => useWorkingSince([], "loading"));
  expect([...hook.result.current]).toEqual([["c", STARTED]]);
});
