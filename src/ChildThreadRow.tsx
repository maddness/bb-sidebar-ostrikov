import { useThreadProgress } from "./ThreadProgress";
import { useRef, useState } from "react";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { useSidebarThreadSplit } from "./bb-sdk";
import { useChildThreadDisplay } from "./ChildThreadDisplay";
import { ProviderGlyph } from "./ProviderGlyph";
import { GrandchildDisclosureButton, type GrandchildDisclosure } from "./GrandchildDisclosure";
import { InlineThreadTitle } from "./InlineThreadTitle";
import { OpenPortsIndicator } from "./OpenPorts";
import { useProjectColor } from "./ProjectColors";
import { ProjectStripe } from "./ProjectFavicon";
import { RateLimitRecovery } from "./RateLimitRecovery";
import { useThreadLimit } from "./RateLimits";
import { RowContextMenu } from "./RowContextMenu";
import { STATUS_SLOT_CLASS, StatusOrTime, threadStatusLabel, useThreadWithDraft } from "./StatusSlot";
import {
  THREAD_CARD_CLASS,
  THREAD_CARD_METADATA_CLASS,
  ThreadCardProject,
  ThreadCardTitle,
  ThreadReviewBadge,
} from "./ThreadCardContent";
import { ThreadDetailsTooltip } from "./ThreadDetailsTooltip";
import { ThreadLocation } from "./ThreadMetadata";
import { threadDisplayTitle } from "./inbox";
import { canParkThread } from "./lifecycle";
import { cn } from "./lib/utils";
import { limitStatus } from "./rate-limit-labels";
import { useWorkingSinceContext } from "./useWorkingSince";

export function ChildThreadRow({
  thread,
  relation,
  now = Date.now(),
  isActive,
  foreign,
  projectName,
  projectIconUrl,
  showProject,
  showEnvironment,
  working,
  compact: compactByDefault,
  onThreadOpen,
  disclosure,
}: {
  thread: PluginSidebarThread;
  relation: string;
  now?: number;
  isActive: boolean;
  foreign: boolean;
  projectName: string | null;
  projectIconUrl: string;
  showProject: boolean;
  showEnvironment: boolean;
  working: boolean;
  compact: boolean;
  /** Runs on a click that bb's link routing opens; it does not navigate. */
  onThreadOpen: () => void;
  disclosure?: GrandchildDisclosure;
}) {
  const title = threadDisplayTitle(thread);
  const workingSince = useWorkingSinceContext();
  const statusThread = useThreadWithDraft(thread);
  const limit = useThreadLimit(thread);
  const visibleStatus = limit ? limitStatus(limit) : threadStatusLabel(statusThread, workingSince.get(thread.id), now);
  const [isRenaming, setIsRenaming] = useState(false);
  const compactAtRenameStart = useRef(false);
  const compact = isRenaming ? compactAtRenameStart.current : compactByDefault;
  const { progress, clock } = useThreadProgress(thread, now, compact);
  const changeRenaming = (editing: boolean) => {
    if (editing) compactAtRenameStart.current = compact;
    setIsRenaming(editing);
  };
  const { splitProps, layout } = useSidebarThreadSplit(thread.id);
  const projectColor = useProjectColor(thread.projectId);
  const RowAction = isRenaming ? "div" : "a";
  const accessibleName = [
    `Open ${relation} thread: ${title}`,
    foreign ? `in ${projectName ? `project ${projectName}` : "another project"}` : null,
    visibleStatus,
  ]
    .filter(Boolean)
    .join(", ");
  const { iconStyle, providerById } = useChildThreadDisplay();
  const providerIcon =
    iconStyle === "provider" ? (
      <span data-child-provider-icon="" className="flex shrink-0 items-center">
        <ProviderGlyph providerId={thread.providerId} provider={providerById.get(thread.providerId) ?? null} />
      </span>
    ) : null;
  const project = showProject ? (
    <ThreadCardProject
      thread={thread}
      name={projectName}
      iconUrl={projectIconUrl}
      color={projectColor}
      working={!!projectName && working}
      foreign={foreign}
    />
  ) : null;
  const status = !limit ? (
    <span data-thread-status="" className={cn(STATUS_SLOT_CLASS, "w-auto max-w-28")}>
      <StatusOrTime thread={thread} now={now} />
    </span>
  ) : null;
  const controls = (
    <>
      {limit ? (
        <span className="pointer-events-auto shrink-0">
          <RateLimitRecovery thread={thread} />
        </span>
      ) : null}
      {disclosure ? <GrandchildDisclosureButton title={title} {...disclosure} /> : null}
    </>
  );
  const showLocation = showEnvironment && (thread.environment?.branchName || thread.host);

  return (
    <RowContextMenu thread={thread} canArchive={canParkThread(thread)} onRename={() => changeRenaming(true)}>
      <div
        data-child-thread-row=""
        data-child-compact={compact ? "" : undefined}
        data-active={isActive ? "true" : undefined}
        className={cn(
          THREAD_CARD_CLASS,
          compact ? "flex h-8 items-center gap-2 text-xs" : "flex items-end gap-1 py-2",
          isActive ? "bg-sidebar-accent" : "hover:bg-sidebar-accent/60",
          !isActive && layout !== null && "bg-sidebar-accent/30",
          !isActive &&
            thread.hasPendingInteraction &&
            "bg-[color:var(--bb-sidebar-needs-you-tint)] hover:bg-[color:var(--bb-sidebar-needs-you-tint-hover)] shadow-[inset_2px_0_0_0_var(--bb-sidebar-needs-you-accent)]",
        )}
      >
        {showProject && projectName ? (
          <ProjectStripe projectId={thread.projectId} view={compact ? "collapsed" : "full"} />
        ) : null}
        <ThreadDetailsTooltip thread={thread} disabled={isRenaming} isOpen={isActive}>
          <RowAction
            data-child-thread-id={thread.id}
            data-thread-footer={compact ? "compact" : ""}
            href={isRenaming ? undefined : thread.href}
            aria-label={isRenaming ? undefined : accessibleName}
            aria-current={isActive && !isRenaming ? "page" : undefined}
            draggable={false}
            onPointerDown={isRenaming ? undefined : splitProps.onPointerDown}
            onClick={isRenaming ? undefined : onThreadOpen}
            onKeyDown={isRenaming ? (event) => event.stopPropagation() : undefined}
            className={cn(
              "min-w-0 rounded-md outline-none focus-visible:ring-1 focus-visible:ring-ring",
              compact ? "flex flex-1 items-center gap-1.5 self-stretch" : "bb-sidebar-child-card-link",
              isRenaming
                ? "cursor-auto"
                : cn(
                    splitProps.onPointerDown ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
                    !compact && "after:absolute after:inset-0",
                  ),
            )}
          >
            <div data-thread-copy="">
              {compact ? (
                <InlineThreadTitle
                  thread={thread}
                  editing={isRenaming}
                  onEditingChange={changeRenaming}
                  className="min-w-0 truncate text-foreground font-normal"
                />
              ) : (
                <ThreadCardTitle
                  thread={thread}
                  stacked={showProject}
                  editing={isRenaming}
                  onEditingChange={changeRenaming}
                />
              )}
              {progress}
            </div>
            {providerIcon}
            {clock}
            <ThreadReviewBadge thread={thread} />
            {project}
            {status}
            {compact ? (
              <OpenPortsIndicator thread={thread} />
            ) : showLocation ? (
              <ThreadLocation thread={thread} />
            ) : null}
          </RowAction>
        </ThreadDetailsTooltip>
        <div
          data-child-card-metadata=""
          className={cn(THREAD_CARD_METADATA_CLASS, "min-h-4 [&>button]:pointer-events-auto")}
        >
          {!compact ? <OpenPortsIndicator thread={thread} /> : null}
          {controls}
        </div>
      </div>
    </RowContextMenu>
  );
}
