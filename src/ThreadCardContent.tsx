import { useEffect, useRef, type CSSProperties } from "react";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { useArcanumReviews, useEnvironmentPullRequest } from "./bb-sdk";
import { arcanumWorktreeBranch } from "./arcanum-reviews";
import { useLiveThread } from "./ThreadProgress";
import { InlineThreadTitle } from "./InlineThreadTitle";
import { ProjectFavicon, ProjectLabel } from "./ProjectFavicon";
import { cn } from "./lib/utils";

export const THREAD_CARD_CLASS =
  "group/card relative rounded-md px-2.5 transition-colors duration-150 ease-out motion-reduce:transition-none";

export const THREAD_CARD_METADATA_CLASS =
  "pointer-events-none relative flex items-center gap-1.5 text-2xs text-muted-foreground";

export function ThreadReviewRefresh({
  threads,
  settled,
}: {
  threads: readonly PluginSidebarThread[];
  settled: ReadonlySet<string> | null;
}) {
  const keys = settled
    ? [
        ...new Set(
          threads.flatMap((thread) => {
            const environment = thread.environment;
            return !thread.isArchived &&
              !thread.isHidden &&
              !settled.has(thread.id) &&
              environment?.id &&
              arcanumWorktreeBranch(environment.path)
              ? [environment.id]
              : [];
          }),
        ),
      ]
    : [];
  const { refetch } = useArcanumReviews(keys);
  const latestRefetch = useRef(refetch);
  latestRefetch.current = refetch;
  const hasKeys = keys.length > 0;
  useEffect(() => {
    if (!hasKeys) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void latestRefetch.current();
    }, 120_000);
    return () => window.clearInterval(timer);
  }, [hasKeys]);
  return null;
}

const reviewPills = {
  PR: {
    title: "Pull request created",
    colors: "bg-[color:var(--bb-sidebar-badge-created-bg)] text-[color:var(--bb-sidebar-badge-created-fg)]",
  },
  LGTM: {
    title: "Pull request approved",
    colors: "bg-[color:var(--bb-sidebar-badge-done-bg)] text-[color:var(--bb-sidebar-badge-done-fg)]",
  },
  MRGD: {
    title: "Pull request merged",
    colors: "bg-[color:var(--bb-sidebar-badge-merged-bg)] text-[color:var(--bb-sidebar-badge-merged-fg)]",
  },
};

export function ThreadReviewBadge({ thread }: { thread: PluginSidebarThread }) {
  const environment = useLiveThread(thread) ? thread.environment : null;
  const isArcanum = !!arcanumWorktreeBranch(environment?.path);
  const arcanumKey = isArcanum ? environment?.id : null;
  const { data } = useArcanumReviews(arcanumKey ? [arcanumKey] : []);
  const github = useEnvironmentPullRequest(isArcanum ? null : (environment?.id ?? null));
  const badge = arcanumKey
    ? data?.[arcanumKey]
    : github?.state === "merged"
      ? "MRGD"
      : github?.state === "open" && github.review?.state === "approved"
        ? "LGTM"
        : null;
  const pill = badge && reviewPills[badge];
  if (!pill) return null;
  return (
    <span
      data-review-badge={badge}
      title={pill.title}
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full", pill.colors)}
    >
      {badge === "MRGD" ? "Merged" : badge}
    </span>
  );
}

export function ThreadCardProject({
  thread,
  name,
  iconUrl,
  color,
  working,
  foreign = false,
}: {
  thread: PluginSidebarThread;
  name: string | null;
  iconUrl: string;
  color?: CSSProperties;
  working: boolean;
  foreign?: boolean;
}) {
  const { projectId } = thread;
  return (
    <span
      data-settle-fade=""
      data-thread-project=""
      data-foreign-project={foreign ? projectId : undefined}
      className="flex min-w-0 items-center gap-1 text-2xs font-medium text-muted-foreground"
    >
      {name ? <ProjectFavicon projectId={projectId} src={iconUrl} name={name} className="size-3" /> : null}
      <ProjectLabel
        style={color}
        className={cn("min-w-0 truncate", color && "bb-sidebar-project-name")}
        working={working}
      >
        {name ?? " "}
      </ProjectLabel>
    </span>
  );
}

export function ThreadCardTitle({
  thread,
  woke = false,
  stacked,
  editing,
  onEditingChange,
}: {
  thread: PluginSidebarThread;
  woke?: boolean;
  stacked: boolean;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
}) {
  const emphasis = woke ? "woke" : thread.isUnread ? "unread" : thread.indicator === "none" ? "read-idle" : "active";
  return (
    <div
      data-row-emphasis={emphasis}
      data-settle-fade=""
      className={cn(
        "pointer-events-none relative truncate text-sm",
        stacked ? "mt-0.5" : "flex min-w-0 flex-1 items-center gap-1.5",
        editing && "pointer-events-auto",
        emphasis === "read-idle" ? "text-muted-foreground" : "text-foreground",
        "font-normal",
      )}
    >
      <InlineThreadTitle
        thread={thread}
        editing={editing}
        onEditingChange={onEditingChange}
        className={stacked ? undefined : "min-w-0 truncate"}
      />
    </div>
  );
}
