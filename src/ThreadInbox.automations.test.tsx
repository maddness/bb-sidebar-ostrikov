// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderSlot } from "./test-slot";
import { defaultSidebarSettings, inbox, listProps, loadInboxApp, rowLinks, thread } from "./test-inbox";

await loadInboxApp();

const spawned = { originPluginId: "automations" };
const region = (name: string) => within(screen.getByRole("region", { name }));

it("keeps running targets and older spawned runs together and remembers expansion", async () => {
  const options = {
    sidebarThreads: {
      status: "ready" as const,
      projects: [],
      threads: [
        thread({ id: "run", title: "Older run", ...spawned }),
        thread({ id: "target", title: "Renamed", createdAt: 200, indicator: "runtime" }),
        thread({ id: "other", title: "Automations", originPluginId: "other", updatedAt: Date.now() }),
      ],
    },
    rpc: {
      listLifecycle: () => ({ rows: [] }),
      getSidebarSettings: () => ({ ...defaultSidebarSettings, workingShelf: true }),
      listAutomationTargets: () => ["run", "target"],
    },
  };
  renderSlot(inbox, listProps, options);
  const toggle = await screen.findByRole("button", { name: "Automations (2)", expanded: false });
  expect(region("Active").getByRole("link", { name: "Automations" })).toBeDefined();
  expect(screen.queryByRole("region", { name: "Working" })).toBeNull();
  expect(screen.queryByRole("region", { name: "Inactive" })).toBeNull();
  fireEvent.click(toggle);
  const rows = rowLinks(screen.getByRole("region", { name: "Automations" }));
  expect(rows.map((row) => row.getAttribute("aria-label"))).toEqual(["Renamed", "Older run"]);
  expect(rows[0]!.getAttribute("aria-keyshortcuts") ?? "").not.toContain("Alt+ArrowUp");
  cleanup();
  renderSlot(inbox, listProps, options);
  await screen.findByRole("region", { name: "Automations" });
  expect(region("Automations").getByRole("button", { name: "Automations", expanded: true })).toBeDefined();
  expect(region("Automations").getByText("Renamed")).toBeDefined();
});

it("keeps the open child reachable on a folded shelf and skips the empty inbox placeholder", async () => {
  renderSlot(
    inbox,
    { ...listProps, activeThreadId: "child" },
    {
      sidebarThreads: {
        status: "ready",
        projects: [],
        threads: [
          thread({ id: "parent", title: "Daily", ...spawned }),
          thread({ id: "child", title: "Detail", parentThreadId: "parent" }),
          thread({ id: "gone", isArchived: true, ...spawned }),
        ],
      },
      rpc: { listLifecycle: () => ({ rows: [] }), listAutomationTargets: () => ["parent"] },
    },
  );
  await screen.findByRole("region", { name: "Automations" });
  expect(region("Automations").getByRole("button", { name: "Automations (1)", expanded: false })).toBeDefined();
  expect(region("Automations").getByText("Detail")).toBeDefined();
  expect(screen.queryByText(/All clear/)).toBeNull();
  expect(screen.queryByRole("region", { name: "Active" })).toBeNull();
});

it("requires a live schedule for spawned threads and honors new exceptions without a reload", async () => {
  const targets = vi.fn().mockResolvedValueOnce(["enabled"]).mockResolvedValue([]);
  const view = renderSlot(inbox, listProps, {
    sidebarThreads: {
      status: "ready",
      projects: [],
      threads: [
        thread({ id: "enabled", title: "Scheduled", ...spawned }),
        thread({ id: "disabled", title: "Paused", ...spawned }),
        thread({ id: "settled", title: "Done", ...spawned }),
      ],
    },
    rpc: {
      listLifecycle: () => ({
        rows: [{ threadId: "settled", settledAt: Date.now(), snoozedUntil: null, snoozedAt: null }],
      }),
      listAutomationTargets: targets,
    },
  });
  await screen.findByRole("button", { name: "Automations (1)" });
  expect(targets.mock.calls[0]![0]).toEqual({ spawnedThreadIds: ["disabled", "enabled"] });
  expect(region("Active").getByText("Paused")).toBeDefined();
  await view.emitRealtime("sidebar-settings", {});
  await waitFor(() => expect(screen.queryByRole("region", { name: "Automations" })).toBeNull());
  expect(region("Active").getByText("Scheduled")).toBeDefined();
});

it("honors pins and lifecycle shelves before automation placement", async () => {
  const now = Date.now();
  const listAutomationTargets = vi.fn(() => []);
  renderSlot(inbox, listProps, {
    sidebarThreads: {
      status: "ready",
      projects: [],
      threads: ["Pinned", "Settled", "Parked", "Snoozed"].map((id) =>
        thread({ id, title: id + " run", ...spawned, isPinned: id === "Pinned" }),
      ),
    },
    rpc: {
      listAutomationTargets,
      listLifecycle: () => ({
        rows: [
          { threadId: "Settled", settledAt: now, snoozedUntil: null, snoozedAt: null },
          { threadId: "Parked", parkedAt: now, settledAt: null, snoozedUntil: null, snoozedAt: null },
          { threadId: "Snoozed", settledAt: null, snoozedUntil: now + 60_000, snoozedAt: now },
        ],
      }),
    },
  });
  await screen.findByRole("region", { name: "Settled" });
  expect(region("Pinned").getByText("Pinned run")).toBeDefined();
  for (const name of ["Settled", "Parked", "Snoozed"]) {
    fireEvent.click(region(name).getByRole("button", { expanded: false }));
    expect(region(name).getByText(name + " run")).toBeDefined();
  }
  expect(screen.queryByRole("region", { name: "Automations" })).toBeNull();
  expect(listAutomationTargets).not.toHaveBeenCalled();
});

it("retains targets on read failure and releases them when their schedule goes away", async () => {
  const targets = vi
    .fn()
    .mockResolvedValueOnce(["target"])
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue([]);
  renderSlot(inbox, listProps, {
    sidebarThreads: { status: "ready", projects: [], threads: [thread({ id: "target" })] },
    rpc: { listLifecycle: () => ({ rows: [] }), listAutomationTargets: targets },
  });
  await screen.findByRole("region", { name: "Automations" });
  const refresh = () =>
    act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
  await refresh();
  expect(screen.queryByRole("region", { name: "Active" })).toBeNull();
  await refresh();
  await waitFor(() => expect(screen.queryByRole("region", { name: "Automations" })).toBeNull());
  expect(region("Active").getByText("A thread")).toBeDefined();
});
