// @vitest-environment jsdom
import { cleanup } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { renderSlot } from "./test-slot";
import { thread } from "./test-inbox";
import { useThreadActions } from "./bb-sdk";

afterEach(cleanup);

it.each([null, "env_1"])("binds the thread id with sidebar environment %s", (id) => {
  const selected = thread({
    environment: {
      id,
      path: "/workspace",
      name: null,
      branchName: null,
      isWorktree: null,
      providerId: null,
      workspaceDisplayKind: null,
    },
  });
  const targets: { id: string }[] = [];
  renderSlot(
    {
      component: () => {
        useThreadActions(selected, { keys: ["bb--core/pin"] });
        return null;
      },
    },
    {},
    {
      threadActions: (target) => {
        targets.push(target);
        return [];
      },
    },
  );
  expect(targets.at(-1)).toEqual({ id: selected.id });
});
