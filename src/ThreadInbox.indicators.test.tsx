// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { deferred, inbox, listProps, loadInboxApp, stubIntersectionObservers, thread } from "./test-inbox";
import { renderSlot } from "./test-slot";

await loadInboxApp();

it("keeps titles separate from the indicators, including a child with its own disclosure", async () => {
  const { notify } = stubIntersectionObservers();
  const headState = vi.fn().mockRejectedValue(new Error("Context usage must not be fetched"));
  const progress = vi.fn(() => ({
    parent: { line: "Проверяем сборку BB", replyAt: now - 600000 },
    child: { line: "Ищем причину", replyAt: now - 3600000 },
  }));
  const now = Math.floor(Date.now() / 60000) * 60000;
  vi.setSystemTime(now);
  try {
    const view = renderSlot(inbox, listProps, {
      sidebarThreads: {
        status: "ready",
        projects: [],
        threads: [
          thread({ id: "parent", title: "Parent", updatedAt: now, experimental_statusChangedAt: now - 240000 }),
          thread({
            id: "child",
            title: "Child",
            parentThreadId: "parent",
            updatedAt: now,
            experimental_statusChangedAt: now - 120000,
          }),
          thread({ id: "grandchild", title: "Grandchild", parentThreadId: "child" }),
        ],
      },
      sdk: { threads: { experimental_headState: headState } },
      rpc: { listLifecycle: () => ({ rows: [] }), getThreadProgressWithTime: progress },
    });
    const card = screen.getByText("Parent").closest<HTMLElement>("[data-parent-card]")!;
    const footer = card.querySelector<HTMLElement>(":scope > div.h-5")!;
    expect(footer.hasAttribute("data-thread-footer")).toBe(true);
    expect(footer.previousElementSibling?.textContent).toBe("Parent");
    expect(within(footer).getByText("4m")).toBeDefined();
    fireEvent.click(within(footer).getByRole("button", { name: "1 child thread" }));
    const child = screen.getByText("Child").closest<HTMLElement>("[data-child-thread-row]")!;
    expect(child.querySelector("[data-child-thread-id]")?.firstElementChild?.textContent).toBe("Child");
    expect(within(child).getByText("2m").closest("[data-thread-footer]")).not.toBeNull();
    expect(headState).not.toHaveBeenCalled();
    await act(async () => {
      notify(card, true);
      notify(child, true);
    });
    await waitFor(() => expect(within(card).getByText("проверяем сборку BB")).toBeDefined());
    expect(within(child).getByText("ищем причину")).toBeDefined();
    expect(card.querySelector("[data-thread-clock]")?.textContent).toBe("10m");
    expect(child.querySelector("[data-thread-clock]")?.textContent).toBe("1h");
    expect(card.querySelector("[data-context-usage]")).toBeNull();
    expect(child.querySelector("[data-context-usage]")).toBeNull();
    expect(headState).not.toHaveBeenCalled();
    fireEvent.click(within(child).getByRole("button", { name: /Show 1 grandchild/ }));
    expect(screen.getByText("Grandchild")).toBeDefined();
    view.unmount();
  } finally {
    vi.unstubAllGlobals();
  }
});

it("waits for lifecycle rows and skips settled trees even when a child is shown", async () => {
  const { notify } = stubIntersectionObservers();
  const progress = vi.fn(() => ({}));
  const lifecycle = deferred<{
    rows: { threadId: string; settledAt: number; snoozedUntil: null; snoozedAt: null }[];
  }>();
  try {
    const view = renderSlot(
      inbox,
      { ...listProps, activeThreadId: "child" },
      {
        sidebarThreads: {
          status: "ready",
          projects: [],
          threads: [
            thread({ id: "parent", title: "Parent" }),
            thread({ id: "child", title: "Child", parentThreadId: "parent" }),
          ],
        },
        rpc: { listLifecycle: () => lifecycle.promise, getThreadProgressWithTime: progress },
      },
    );
    const childCard = () => screen.getByText("Child").closest<HTMLElement>("[data-child-thread-row]")!;
    await act(async () => notify(childCard(), true));
    expect(progress).not.toHaveBeenCalled();
    await act(async () =>
      lifecycle.resolve({ rows: [{ threadId: "parent", settledAt: Date.now(), snoozedUntil: null, snoozedAt: null }] }),
    );
    await screen.findByRole("region", { name: "Settled" });
    await act(async () => notify(childCard(), true));
    expect(progress).not.toHaveBeenCalled();
    view.unmount();
  } finally {
    vi.unstubAllGlobals();
  }
});

it("batches visible cards, refreshes running rows only and suspends in a hidden tab", async () => {
  const { notify } = stubIntersectionObservers();
  vi.useFakeTimers();
  const now = Math.floor(Date.now() / 60_000) * 60_000;
  vi.setSystemTime(now);
  const progress = vi.fn((_input: unknown) => ({
    work: { line: "Проверяем сборку BB", replyAt: now - 3600000 },
    done: { line: "Тесты прошли", replyAt: now - 60000 },
    waiting: { line: null, replyAt: now - 300000 },
  }));
  const view = renderSlot(inbox, listProps, {
    sidebarThreads: {
      status: "ready",
      projects: [],
      threads: [
        thread({ id: "work", title: "Work", status: "active", indicator: "runtime" }),
        thread({ id: "done", title: "Done" }),
        thread({ id: "off", title: "Offscreen", status: "active", indicator: "runtime" }),
        thread({ id: "waiting", title: "Waiting", hasPendingInteraction: true }),
      ],
    },
    rpc: { listLifecycle: () => ({ rows: [] }), getThreadProgressWithTime: progress },
  });
  const card = (title: string) => screen.getByText(title).closest<HTMLElement>("[data-parent-card]")!;
  const advance = async (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  try {
    await advance(300);
    expect(progress).not.toHaveBeenCalled();
    act(() => {
      for (const title of ["Work", "Done", "Waiting"]) notify(card(title), true);
    });
    await advance(200);
    expect(progress).toHaveBeenCalledTimes(1);
    expect(card("Work").querySelector("[data-run-time]")?.getAttribute("data-run-time")).toBe("<1m");
    expect(card("Waiting").querySelector("[data-run-time]")).toBeNull();
    expect(within(card("Waiting")).getByText("Needs you").classList.contains("sr-only")).toBe(true);
    expect(new Set((progress.mock.calls[0]![0] as { threadIds: string[] }).threadIds)).toEqual(
      new Set(["done", "work", "waiting"]),
    );
    const time = (title: string) => card(title).querySelector("[data-thread-clock]")?.textContent;
    expect(time("Work")).toBe("<1m");
    expect(time("Done")).toBe("1m");
    expect(time("Waiting")).toBe("5m");
    const done = card("Done");
    const copy = done.querySelector<HTMLElement>("[data-thread-copy]")!;
    expect(within(copy).getByText("Done")).toBeDefined();
    expect(within(copy).getByText("тесты прошли")).toBeDefined();
    expect(copy.querySelector("[data-thread-status]")).toBeNull();
    expect(done.querySelector("[data-thread-footer] [data-thread-status]")).not.toBeNull();
    expect(within(card("Waiting")).getByText("ждём твоего ответа")).toBeDefined();
    await advance(60000);
    await advance(200);
    expect(time("Work")).toBe("1m");
    expect(time("Done")).toBe("2m");
    expect(time("Waiting")).toBe("6m");
    expect(progress.mock.calls[1]?.[0]).toEqual({ threadIds: ["work"] });
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await advance(61000);
    expect(progress).toHaveBeenCalledTimes(2);
  } finally {
    view.unmount();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

it("keeps the card usable when progress or a timestamp is malformed", async () => {
  const { notify } = stubIntersectionObservers();
  const view = renderSlot(inbox, listProps, {
    sidebarThreads: {
      status: "ready",
      projects: [],
      threads: [thread({ id: "row", title: "Still here", experimental_statusChangedAt: 1e30 })],
    },
    rpc: {
      listLifecycle: () => ({ rows: [] }),
      getThreadProgressWithTime: () => ({ row: { line: {}, replyAt: Date.now() } }),
    },
  });
  const card = screen.getByText("Still here").closest<HTMLElement>("[data-parent-card]")!;
  expect(card.querySelector("time")).toBeNull();
  await act(async () => notify(card, true));
  await waitFor(() => expect(card.querySelector("[data-thread-clock]")).not.toBeNull());
  expect(within(card).getByRole("link", { name: "Still here" })).toBeDefined();
  expect(card.querySelector("[data-progress-line]")).toBeNull();
  view.unmount();
});
