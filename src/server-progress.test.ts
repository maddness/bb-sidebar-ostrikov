import { expect, it, vi } from "vitest";
import { loadPlugin, projectThread } from "./test-server";
import { progressInput } from "./progress-summary";

function message(text: string) {
  return {
    type: "item/completed" as const,
    seq: 1,
    id: "e",
    threadId: "thr_1",
    createdAt: 1,
    scope: { kind: "thread" as const },
    data: { providerThreadId: "p", item: { type: "agentMessage" as const, id: "msg", text } },
  };
}

it("does not reuse a previous turn and distinguishes interruption from completion", () => {
  expect(progressInput([{ type: "turn/started", data: {} }, message("Выкатываю релиз")], true).fallback).toBeNull();
  expect(
    progressInput([{ type: "turn/completed", data: { status: "interrupted" } }, message("Выкатываю релиз")], false),
  ).toEqual({ fallback: "Работа остановлена", text: "" });
});

it("keeps raw tool data, credentials and reasoning out of model inputs and captions", () => {
  expect(
    progressInput(
      [
        {
          type: "item/started",
          data: { item: { type: "commandExecution", command: "npm test -- dummy", aggregatedOutput: "raw" } },
        },
        { type: "item/completed", data: { item: { type: "reasoning", text: "private" } } },
        message("Проверяю [сборку](https://example.com)"),
      ],
      true,
    ),
  ).toEqual({ text: "Проверяю сборку Последний шаг: Запускаем проверки", fallback: "Запускаем проверки" });
  expect(progressInput([message("Проверю пароль пользователя")], true).text).toBe("");
});

it("uses the title service once across windows, skips unchanged inputs and fetches the final reply once", async () => {
  const harness = await loadPlugin();
  await harness.behavior.callRpc("updateSidebarSettings", { aiProgress: true });
  let active = true;
  harness.inspection.sdk.stub("threads.list", async () => [
    projectThread({ id: "thr_1", status: active ? "active" : "idle" }),
  ]);
  const events = vi.fn(async () => [message(active ? "Проверяю сборку" : "Макет готов. Жду одобрения на выкладку.")]);
  harness.inspection.sdk.stub("threads.events.list", events);
  harness.inspection.sdk.stub("system.aiServices", async () => ({
    selections: {
      "thread-title": { mode: "automatic" as const },
      voice: { mode: "off" as const },
      "commit-message": { mode: "off" as const },
    },
    services: [
      {
        id: "bb",
        pluginId: "bb-ai",
        displayName: "bb",
        automaticRank: 0,
        status: { ready: true as const },
        tasks: ["thread-title" as const],
      },
    ],
  }));
  const ai = vi.fn(async () => ({
    status: 200,
    body: { text: JSON.stringify({ 1: active ? "Проверяем сборку" : "Ждём одобрения на выкладку" }) },
  }));
  harness.inspection.sdk.stub("plugins.callRpc", ai);
  const read = () => harness.behavior.callRpc("getThreadProgressWithTime", { threadIds: ["thr_1"] });
  expect(await Promise.all([read(), read()])).toEqual([
    { thr_1: { line: "Проверяем сборку", replyAt: 1 } },
    { thr_1: { line: "Проверяем сборку", replyAt: 1 } },
  ]);
  expect(events).toHaveBeenCalledTimes(1);
  expect(ai).toHaveBeenCalledWith(
    expect.objectContaining({
      pluginId: "bb-account",
      method: "bb-account.v1.fetch",
      input: expect.objectContaining({ path: "/api/ai/v1/complete" }),
    }),
  );
  const now = Date.now();
  vi.spyOn(Date, "now").mockReturnValue(now + 61_000);
  await read();
  expect(events).toHaveBeenCalledTimes(2);
  expect(ai).toHaveBeenCalledTimes(1);
  active = false;
  expect(await read()).toEqual({ thr_1: { line: "Ждём одобрения на выкладку", replyAt: 1 } });
  expect(await read()).toEqual({ thr_1: { line: "Ждём одобрения на выкладку", replyAt: 1 } });
  expect(ai).toHaveBeenCalledTimes(2);
  expect(harness.inspection.sdk.callsTo("threads.experimental_regenerateTitle")).toHaveLength(0);
  await harness.behavior.callRpc("settle", { threadId: "thr_1" });
  expect(await read()).toEqual({});
  expect(events).toHaveBeenCalledTimes(3);
});

it("returns the time of the last top-level answer even when later events changed the row", async () => {
  const harness = await loadPlugin();
  harness.inspection.sdk.stub("threads.list", async () => [
    projectThread({ id: "thr_1", status: "idle", updatedAt: 9000, statusChangedAt: 8000 }),
  ]);
  const nested = message("Вложенный ответ");
  harness.inspection.sdk.stub("threads.events.list", async () => [
    { ...nested, createdAt: 7000, data: { ...nested.data, item: { ...nested.data.item, parentToolCallId: "tool" } } },
    { ...message(""), createdAt: 6500 },
    { ...message("Проверки прошли"), createdAt: 5000 },
    { ...message("Начинаю проверку"), createdAt: 1000 },
  ]);
  const result = await harness.behavior.callRpc("getThreadProgressWithTime", { threadIds: ["thr_1"] });
  expect(result).toEqual({ thr_1: { line: "Проверки прошли", replyAt: 5000 } });
});

it("times an outstanding question without generating a summary for it", async () => {
  const harness = await loadPlugin();
  harness.inspection.sdk.stub("threads.list", async () => [
    projectThread({ id: "thr_1", status: "active", hasPendingInteraction: true }),
  ]);
  harness.inspection.sdk.stub("threads.events.list", async () => [
    {
      ...message(""),
      type: "system/interaction/lifecycle" as const,
      createdAt: 9000,
      data: {
        interaction: {
          id: "question",
          status: "pending" as const,
          statusReason: null,
          origin: { kind: "plugin" as const, pluginId: "test", rendererId: "form" },
          payload: { kind: "plugin" as const, title: "Нужен ответ" },
          resolution: null,
        },
      },
    },
    { ...message("Проверяю сборку"), createdAt: 1000 },
  ]);
  expect(await harness.behavior.callRpc("getThreadProgressWithTime", { threadIds: ["thr_1"] })).toEqual({
    thr_1: { line: null, replyAt: 9000 },
  });
  expect(harness.inspection.sdk.callsTo("system.aiServices")).toHaveLength(0);
});

it("keeps a pre-clock tab's progress text safe to render after a server reload", async () => {
  const harness = await loadPlugin();
  harness.inspection.sdk.stub("threads.list", async () => [
    projectThread({ id: "thr_1", status: "idle", statusChangedAt: 1000 }),
  ]);
  const events = vi.fn(async () => [message("Проверки прошли")]);
  harness.inspection.sdk.stub("threads.events.list", events);
  const input = { threadIds: ["thr_1"] };
  const legacy = (await harness.behavior.callRpc("getThreadProgress", input)) as Record<string, string | null>;
  const text = legacy.thr_1;
  expect(text && text.charAt(0).toLowerCase() + text.slice(1)).toBe("проверки прошли");
  expect(await harness.behavior.callRpc("getThreadProgressWithTime", input)).toEqual({
    thr_1: { line: "Проверки прошли", replyAt: 1 },
  });
  expect(events).toHaveBeenCalledTimes(1);
});

it("keeps live summaries local until explicitly enabled", async () => {
  const harness = await loadPlugin();
  harness.inspection.sdk.stub("threads.list", async () => [projectThread({ id: "thr_1", status: "active" })]);
  harness.inspection.sdk.stub("threads.events.list", async () => [message("Проверяю сборку")]);
  const read = () => harness.behavior.callRpc("getThreadProgress", { threadIds: ["thr_1"] });
  expect(await read()).toEqual({ thr_1: "Проверяю сборку" });
  expect(harness.inspection.sdk.callsTo("system.aiServices")).toHaveLength(0);
  await harness.behavior.callRpc("updateSidebarSettings", { aiProgress: true });
  await read();
  expect(harness.inspection.sdk.callsTo("system.aiServices")).toHaveLength(1);
  await harness.behavior.callRpc("updateSidebarSettings", { aiProgress: false });
  await read();
  expect(harness.inspection.sdk.callsTo("system.aiServices")).toHaveLength(1);
});
