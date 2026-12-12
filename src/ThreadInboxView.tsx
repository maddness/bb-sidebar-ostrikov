import type { ChildExpansion } from "./lib/inbox-preference-codecs";
import type { useSidebarThreads } from "./bb-sdk";
import type { ReactNode } from "react";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { ThreadListLoading, ActiveEmptyState, WorkingEmptyState } from "./ThreadInboxEmptyStates";
import {
  CompactShelf,
  DockableShelves,
  CollapsibleShelf,
  ProjectGroups,
  Shelf,
  SETTLED_PAGE_SIZE,
} from "./ThreadInboxShelves";
import type { ActiveSortMode, ProjectViewGroup } from "./inbox-layout";
import { cn } from "./lib/utils";
import { ActiveSortPicker } from "./ActiveSortPicker";
import { ProjectScopeControls } from "./ProjectScopeControls";
import type { ThreadReorderControls } from "./ThreadCard";
import { useInboxActions } from "./InboxContext";
import { SCROLL_FADE_CLASS } from "./useScrollFade";
import type { useInboxProjectGroups } from "./useInboxProjectGroups";

export interface ShelfExpansionState {
  automations: boolean;
  pinned: boolean;
  working: boolean;
  inactive: boolean;
  parked: boolean;
  snoozed: boolean;
  settled: boolean;
}

interface ShelfThreads {
  threads: readonly PluginSidebarThread[];
  visibleThreads: readonly PluginSidebarThread[];
}

interface ThreadInboxViewProps {
  shelves: Record<"pinned" | "automations" | "working" | "inactive" | "snoozed" | "parked" | "settled", ShelfThreads>;
  scope: readonly string[];
  reorderAnnouncement: string;
  attachScrollFadeRef: (node: HTMLDivElement | null) => void;
  status: ReturnType<typeof useSidebarThreads>["status"];
  childExpansionByParent: ReadonlyMap<string, ChildExpansion>;
  dockShelvesEnabled: boolean;
  attachShelvesMotionRef: (node: HTMLDivElement | null) => void;
  attachDockMotionRef: (node: HTMLDivElement | null) => void;
  expandedShelves: ShelfExpansionState;
  renderActiveThread: (
    thread: PluginSidebarThread,
    shelf: "pinned" | "inbox",
    reorderable?: boolean,
    showProject?: boolean,
    compact?: boolean,
    renameShelf?: "active" | "working" | "inactive",
    showEnvironment?: boolean,
  ) => ReactNode;
  activeSortMode: ActiveSortMode;
  inboxProjectView: readonly ProjectViewGroup[];
  environmentGrouping: Pick<
    ReturnType<typeof useInboxProjectGroups>,
    "groupEnvironments" | "setGroupEnvironments" | "toggleEnvironmentCollapse"
  >;
  reorderControls: (key: string, shelf: "pinned" | "inbox", title: string) => ThreadReorderControls;
  settledLimit: number;
}

export function ThreadInboxView({
  shelves,
  scope,
  reorderAnnouncement,
  attachScrollFadeRef,
  status,
  childExpansionByParent,
  dockShelvesEnabled,
  attachShelvesMotionRef,
  attachDockMotionRef,
  expandedShelves,
  renderActiveThread,
  activeSortMode,
  inboxProjectView,
  environmentGrouping,
  reorderControls,
  settledLimit,
}: ThreadInboxViewProps) {
  const { setExpandedShelves, setActiveSortMode, setSettledLimit } = useInboxActions();
  const { pinned, automations, working, inactive, snoozed, parked, settled } = shelves;
  const toggle = (key: keyof ShelfExpansionState) => () =>
    setExpandedShelves((current) => ({ ...current, [key]: !current[key] }));
  const noActive =
    !pinned.threads.length && !inboxProjectView.length && !automations.threads.length && !inactive.threads.length;
  return (
    <div data-bb-sidebar-root="" className="flex min-h-0 flex-1 flex-col">
      {/* Project scope is plugin-owned; New thread lives in bb's chrome. */}
      <ProjectScopeControls scope={scope} status={status} />

      <p role="status" aria-live="polite" className="sr-only">
        {reorderAnnouncement}
      </p>

      <div
        data-list-motion-scroller=""
        ref={attachScrollFadeRef}
        className={cn("min-h-0 flex-1 overflow-y-auto px-1.5 pb-2", SCROLL_FADE_CLASS)}
      >
        {status === "loading" ? (
          <ThreadListLoading />
        ) : status === "error" ? (
          <p role="status" className="px-2 py-6 text-center text-xs text-muted-foreground">
            Could not load threads.
          </p>
        ) : (
          <DockableShelves
            docked={dockShelvesEnabled}
            attachUpperRef={attachShelvesMotionRef}
            attachLowerRef={attachDockMotionRef}
            upper={
              <>
                {pinned.threads.length > 0 ? (
                  <CollapsibleShelf
                    label="Pinned"
                    icon="Pin"
                    count={pinned.threads.length}
                    expanded={expandedShelves.pinned}
                    onToggle={toggle("pinned")}
                  >
                    <Shelf label={null}>
                      {pinned.visibleThreads.map((thread) => renderActiveThread(thread, "pinned"))}
                    </Shelf>
                  </CollapsibleShelf>
                ) : null}
                {inboxProjectView.length > 0 ? (
                  <section aria-label="Active">
                    <ProjectGroups
                      units={inboxProjectView}
                      sortPicker={
                        <ActiveSortPicker
                          mode={activeSortMode}
                          onModeChange={setActiveSortMode}
                          groupEnvironments={environmentGrouping.groupEnvironments}
                          onGroupEnvironmentsChange={environmentGrouping.setGroupEnvironments}
                        />
                      }
                      onToggleEnvironment={environmentGrouping.toggleEnvironmentCollapse}
                      reorderControls={(unit, name) =>
                        reorderControls(unit.key, "inbox", `${name} ${unit.environment ? "environment" : "project"}`)
                      }
                      renderThread={(thread, environmentGrouped) =>
                        renderActiveThread(thread, "inbox", true, false, false, "active", !environmentGrouped)
                      }
                    />
                  </section>
                ) : null}
                {noActive ? working.threads.length ? <WorkingEmptyState /> : <ActiveEmptyState /> : null}
              </>
            }
            lower={
              <>
                {working.threads.length > 0 ? (
                  <CollapsibleShelf
                    label="Working"
                    icon="Working"
                    count={working.threads.length}
                    expanded={expandedShelves.working}
                    onToggle={toggle("working")}
                  >
                    <Shelf label={null}>
                      {/* One line, like every shelf after Active. */}
                      {working.visibleThreads.map((thread) =>
                        renderActiveThread(thread, "inbox", false, true, true, "working"),
                      )}
                    </Shelf>
                  </CollapsibleShelf>
                ) : null}
                {automations.threads.length > 0 ? (
                  <CollapsibleShelf
                    label="Automations"
                    icon="Calendar"
                    count={automations.threads.length}
                    expanded={expandedShelves.automations}
                    onToggle={toggle("automations")}
                  >
                    <Shelf label={null}>
                      {automations.visibleThreads.map((thread) => renderActiveThread(thread, "inbox", false))}
                    </Shelf>
                  </CollapsibleShelf>
                ) : null}
                {inactive.threads.length > 0 ? (
                  <CollapsibleShelf
                    label="Inactive"
                    icon="PauseCircle"
                    count={inactive.threads.length}
                    expanded={expandedShelves.inactive}
                    onToggle={toggle("inactive")}
                  >
                    <Shelf label={null}>
                      {inactive.visibleThreads.map((thread) =>
                        renderActiveThread(thread, "inbox", false, true, false, "inactive"),
                      )}
                    </Shelf>
                  </CollapsibleShelf>
                ) : null}
                <CompactShelf
                  label="Snoozed"
                  icon="Clock"
                  threads={snoozed.threads}
                  expanded={expandedShelves.snoozed}
                  onToggle={toggle("snoozed")}
                  shelf="snoozed"
                  childExpansionByParent={childExpansionByParent}
                  visibleThreads={snoozed.visibleThreads}
                />
                <CompactShelf
                  label="Parked"
                  icon="Car"
                  threads={parked.threads}
                  expanded={expandedShelves.parked}
                  onToggle={toggle("parked")}
                  shelf="parked"
                  childExpansionByParent={childExpansionByParent}
                  visibleThreads={parked.visibleThreads}
                />
                <CompactShelf
                  label="Settled"
                  icon="Meditation"
                  threads={settled.threads}
                  expanded={expandedShelves.settled}
                  onToggle={toggle("settled")}
                  shelf="settled"
                  childExpansionByParent={childExpansionByParent}
                  visibleThreads={settled.visibleThreads}
                  settledLimit={settledLimit}
                  onLoadMore={() => setSettledLimit((limit) => limit + SETTLED_PAGE_SIZE)}
                />
              </>
            }
          />
        )}
      </div>
    </div>
  );
}
