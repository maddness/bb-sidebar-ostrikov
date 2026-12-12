import { useRpc, type PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useWorkingSinceContext } from "./useWorkingSince";
import { threadTimeLabel } from "./relative-time";
import type { bbSidebarRpcContract, ThreadProgressResult } from "./contract";
import { useWorkingForDisplay } from "./StatusSlot";
import { useThreadLimit } from "./RateLimits";

type Callback = (result: ThreadProgressResult | null) => void;
type RequestLine = (id: string, callback: Callback) => () => void;
export const SettledThreadsContext = createContext<ReadonlySet<string> | null>(null);
export const ProgressContext = createContext<RequestLine | null>(null);

export function ProgressProvider({ children }: { children: ReactNode }) {
  const rpc = useRpc<typeof bbSidebarRpcContract>();
  const [shown, setShown] = useState(!document.hidden);
  useEffect(() => {
    const update = () => setShown(!document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  const request = useMemo<RequestLine>(() => {
    const queue = new Map<string, Callback>();
    let timer: number | undefined;
    function flush() {
      timer = undefined;
      const batch = [...queue];
      queue.clear();
      if (document.hidden) return;
      for (let i = 0; i < batch.length; i += 64) {
        const group = batch.slice(i, i + 64);
        void rpc
          .call("getThreadProgressWithTime", { threadIds: group.map(([id]) => id) })
          .then((lines) => {
            for (const [id, send] of group) send(lines[id] ?? null);
          })
          .catch(() => {
            /* Keep the last line during a temporary disconnect. */
          });
      }
    }
    return (id, callback) => {
      let active = true;
      const send: Callback = (line) => {
        if (active) callback(line);
      };
      queue.set(id, send);
      timer ??= window.setTimeout(flush, 150);
      return () => {
        active = false;
        if (queue.get(id) === send) queue.delete(id);
        if (!queue.size) {
          window.clearTimeout(timer);
          timer = undefined;
        }
      };
    };
  }, [rpc]);
  return <ProgressContext.Provider value={shown ? request : null}>{children}</ProgressContext.Provider>;
}

export function useLiveThread(thread: PluginSidebarThread) {
  const settled = useContext(SettledThreadsContext);
  return settled !== null && !settled.has(thread.id) && !thread.isArchived && !thread.isHidden;
}

export function useThreadProgress(thread: PluginSidebarThread, now: number, compact: boolean) {
  const marker = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const live = useLiveThread(thread);
  useEffect(() => {
    const card = marker.current?.closest("[data-parent-card], [data-child-thread-row]");
    if (!card || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setVisible(!!entry?.isIntersecting));
    observer.observe(card);
    return () => observer.disconnect();
  }, [compact]);
  const request = useContext(ProgressContext);
  const running = useWorkingForDisplay()(thread);
  const limit = useThreadLimit(thread);
  const waiting = thread.hasPendingInteraction || thread.indicator === "waiting-for-input";
  const failed = thread.status === "error" || thread.indicator === "unread-error" || thread.queuedWork === "failed";
  const immediate = waiting
    ? "Ждём твоего ответа"
    : limit
      ? "Ждём обновления лимита"
      : failed
        ? "Работа прервана ошибкой"
        : !running && thread.queuedWork === "waiting"
          ? "В очереди на запуск"
          : null;
  const revision = [thread.id, thread.status, thread.experimental_statusChangedAt, running, immediate].join("/");
  const [summary, setSummary] = useState<{ revision: string; result: ThreadProgressResult | null }>();
  const minute = running && !immediate ? now : 0;
  useEffect(() => {
    if (!live || !visible || !request) return;
    return request(thread.id, (result) => setSummary({ revision, result }));
  }, [thread.id, live, visible, request, revision, minute]);

  const result = summary?.revision === revision ? summary.result : null;
  const line = typeof result?.line === "string" ? result.line : null;
  const text = immediate ?? line ?? (running ? "Работаем над задачей" : null);
  const progress =
    !live || !request || !text ? (
      <span hidden ref={marker} />
    ) : (
      <span
        ref={marker}
        data-progress-line={waiting ? "waiting" : failed ? "failed" : running ? "running" : "idle"}
        className="pointer-events-none relative min-w-0 truncate text-xs text-muted-foreground"
      >
        {text.charAt(0).toLowerCase() + text.slice(1)}
      </span>
    );
  const clock = <ThreadClock thread={thread} now={now} running={running && !immediate} replyAt={result?.replyAt} />;
  return { progress, clock, isVisible: live && (visible || typeof IntersectionObserver === "undefined") };
}

export function ThreadClock({
  thread,
  now,
  running = false,
  replyAt,
}: {
  thread: PluginSidebarThread;
  now: number;
  running?: boolean;
  replyAt?: number | null;
}) {
  const start = useWorkingSinceContext().get(thread.id);
  const transition = thread.experimental_statusChangedAt;
  const since = running
    ? (start ?? (transition || now))
    : (replyAt ?? (transition || thread.latestAttentionAt || thread.createdAt));
  // Sample the wall clock on the shared minute tick. Flooring the tick
  // itself would leave a new run at <1m for nearly two minutes.
  const tick = useMemo(() => Date.now(), [now]);
  // A stale or corrupted timestamp must not throw during the entire sidebar render.
  const date = new Date(since);
  if (!Number.isFinite(date.getTime())) return null;
  const value = threadTimeLabel(since, tick);
  const label = running ? "Время работы" : "С последнего ответа";
  return (
    <time
      dateTime={date.toISOString()}
      data-thread-clock={running ? "working" : "idle"}
      aria-label={`${label}: ${value}`}
      className="pointer-events-none inline-flex items-center justify-center rounded-full tabular-nums"
    >
      {value}
    </time>
  );
}
