import { useCallback, useRef } from "react";
import { useBbNavigate, type PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import type { LifecycleApi } from "./useLifecycle";
import { useSnoozeCommands } from "./useSnoozeCommands";

/**
 * The row actions that file a thread away, plus the palette commands that run
 * through them. Leaving the open thread for a shelf lands on New thread.
 */
export function useShelveActions({
  threads,
  scope,
  lifecycle,
  activeThreadId,
  onNavigate,
  openBackgroundComposer,
}: {
  threads: readonly PluginSidebarThread[];
  scope: readonly string[];
  lifecycle: LifecycleApi;
  activeThreadId: string | null;
  onNavigate: () => void;
  openBackgroundComposer: (projectId: string) => void;
}) {
  const navigate = useBbNavigate();
  const activeThreadIdRef = useRef(activeThreadId);
  activeThreadIdRef.current = activeThreadId;

  const openFocusedComposer = useCallback(
    (projectId: string) => {
      navigate.toCompose({ projectId, focusPrompt: true });
      onNavigate();
    },
    [navigate, onNavigate],
  );

  const shelveActiveThread = useCallback(
    async (thread: PluginSidebarThread, mutation: () => Promise<boolean>, openComposer = openFocusedComposer) => {
      const shelved = await mutation();
      if (shelved && activeThreadIdRef.current === thread.id) openComposer(thread.projectId);
      return shelved;
    },
    [openFocusedComposer],
  );

  const parkThread = useCallback(
    (thread: PluginSidebarThread) =>
      void shelveActiveThread(thread, () => lifecycle.park(thread.id), openBackgroundComposer),
    [shelveActiveThread, lifecycle, openBackgroundComposer],
  );
  const settleThread = useCallback(
    (thread: PluginSidebarThread) =>
      shelveActiveThread(thread, () => lifecycle.settle(thread.id), openBackgroundComposer),
    [shelveActiveThread, lifecycle, openBackgroundComposer],
  );
  const snoozeThread = useCallback(
    (thread: PluginSidebarThread, until: number) =>
      void shelveActiveThread(thread, () => lifecycle.snooze(thread.id, until)),
    [shelveActiveThread, lifecycle],
  );
  useSnoozeCommands(threads, scope, lifecycle, snoozeThread);

  return { parkThread, settleThread, snoozeThread };
}
