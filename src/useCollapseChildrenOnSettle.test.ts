// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useState } from "react";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import type { ChildExpansion } from "./lib/inbox-preference-codecs";
import { useCollapseChildrenOnSettle } from "./useCollapseChildrenOnSettle";

afterEach(cleanup);

const thread = (id: string) => ({ id }) as PluginSidebarThread;

function setup(initial: {
  settled: string[];
  settledAt: Record<string, number | null>;
  expanded: string[];
  collapsed?: string[];
}) {
  return renderHook(
    ({ settled, settledAt }: { settled: string[]; settledAt: Record<string, number | null> }) => {
      const [expansion, setExpansion] = useState(
        () =>
          new Map<string, ChildExpansion>([
            ...initial.expanded.map((id) => [id, "expanded"] as const),
            ...(initial.collapsed ?? []).map((id) => [id, "collapsed"] as const),
          ]),
      );
      useCollapseChildrenOnSettle(
        settled.map(thread),
        { settledAtFor: (item) => settledAt[item.id] ?? null },
        setExpansion,
      );
      return { expansion, setExpansion };
    },
    { initialProps: { settled: initial.settled, settledAt: initial.settledAt } },
  );
}

it("keeps children expanded for threads that were already settled when the sidebar loaded", () => {
  const hook = setup({ settled: ["old"], settledAt: { old: Date.now() - 86_400_000 }, expanded: ["old"] });
  expect([...hook.result.current.expansion.keys()]).toEqual(["old"]);
});

it("collapses children when a thread is settled, and keeps them expanded again afterwards", () => {
  const settledAt = Date.now();
  const hook = setup({ settled: [], settledAt: {}, expanded: ["parent", "other"] });
  hook.rerender({ settled: ["parent"], settledAt: { parent: settledAt } });
  expect([...hook.result.current.expansion.keys()]).toEqual(["other"]);
  act(() => hook.result.current.setExpansion((current) => new Map(current).set("parent", "expanded")));
  hook.rerender({ settled: ["parent"], settledAt: { parent: settledAt } });
  expect(hook.result.current.expansion.has("parent")).toBe(true);
});

it("treats a settle from just before the sidebar loaded as new", () => {
  const hook = setup({ settled: ["parent"], settledAt: { parent: Date.now() - 5_000 }, expanded: ["parent"] });
  expect(hook.result.current.expansion.has("parent")).toBe(false);
});

it("collapses a thread settled again after being un-settled", () => {
  const settledAt = Date.now() - 86_400_000;
  const hook = setup({ settled: ["parent"], settledAt: { parent: settledAt }, expanded: ["parent"] });
  hook.rerender({ settled: [], settledAt: {} });
  hook.rerender({ settled: ["parent"], settledAt: { parent: Date.now() } });
  expect(hook.result.current.expansion.has("parent")).toBe(false);
});

it("keeps an explicit collapse when the parent settles", () => {
  const hook = setup({ settled: [], settledAt: {}, expanded: [], collapsed: ["parent"] });
  hook.rerender({ settled: ["parent"], settledAt: { parent: Date.now() } });
  expect(hook.result.current.expansion.get("parent")).toBe("collapsed");
});
