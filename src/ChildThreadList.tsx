import type { ChildExpansion } from "./lib/inbox-preference-codecs";
import { useInboxChildList, type InboxChildListInputs } from "./InboxContext";
import { useSidebarThreads } from "./bb-sdk";
import { useId, useState, type ReactNode } from "react";
import { useRealtime, type PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { Icon } from "./components/Icon";
import { Tooltip } from "./components/Tooltip";
import { Disc } from "./Disc";
import { cn } from "./lib/utils";
import { StatusGlyph } from "./StatusGlyph";
import { useWorkingForDisplay } from "./StatusSlot";
import { threadDisplayTitle } from "./inbox";
import { ChildThreadRow } from "./ChildThreadRow";
import { isWorkingTree } from "./working-tree";
import {
  childStatusIndicator,
  childStatusKind,
  childStatusPhrase,
  childStatusSummary,
  childSubtree,
  type ThreadWorking,
} from "./child-status";
import { childStatusBadgeClass } from "./GrandchildDisclosure";
import { childThreadSortOf, type ChildThreadSort } from "./sidebar-settings";
import { compareChildThreads, useChildThreadDisplay } from "./ChildThreadDisplay";
import { ProviderGlyph } from "./ProviderGlyph";
import { projectIconUrl } from "./project-icons";
import { PROJECT_ICONS_CHANNEL } from "./realtime-channels";
const MAX_CHILD_DOTS = 3;

export function childThreadsByParent(
  threads: readonly PluginSidebarThread[],
  sort: ChildThreadSort = childThreadSortOf(null),
): ReadonlyMap<string, readonly PluginSidebarThread[]> {
  const result = new Map<string, PluginSidebarThread[]>();
  for (const thread of threads) {
    if (thread.isArchived || !thread.parentThreadId) continue;
    const siblings = result.get(thread.parentThreadId) ?? [];
    siblings.push(thread);
    result.set(thread.parentThreadId, siblings);
  }
  for (const siblings of result.values()) {
    siblings.sort(compareChildThreads(sort));
  }
  return result;
}

/**
 * Whether a child earns a row while its section is collapsed: anything with
 * a status to report (failed, waiting on the user, finished but unread, or
 * still working). Read and idle children fold away; so does any indicator bb
 * ships later, until it is given a kind. This is the same set the collapsed
 * badge counts, so the rows and the badge never disagree.
 */
function childNeedsAttention(thread: PluginSidebarThread, isWorking: ThreadWorking): boolean {
  return childStatusKind(thread, isWorking) !== null;
}

/** Children retained while collapsed, including paths to visible descendants. */
export function collapsedChildThreads(
  threads: readonly PluginSidebarThread[],
  childrenByParent: ReadonlyMap<string, readonly PluginSidebarThread[]>,
  activeThreadId: string | null | undefined,
  showAttentionChildren: boolean,
  isWorking: ThreadWorking,
): PluginSidebarThread[] {
  return threads.filter((child) => {
    if (child.isArchived) return false;
    return childSubtree([child], childrenByParent).some(
      (descendant) =>
        descendant.id === activeThreadId || (showAttentionChildren && childNeedsAttention(descendant, isWorking)),
    );
  });
}

function ChildThreadDots({ threads }: { threads: readonly PluginSidebarThread[] }) {
  const { iconStyle, providerById } = useChildThreadDisplay();
  const visibleThreads = threads.filter((thread) => !thread.isArchived);
  if (iconStyle === "provider") {
    // One glyph per agent: three identical logos would say nothing.
    const providerIds = [...new Set(visibleThreads.map((thread) => thread.providerId))].slice(0, MAX_CHILD_DOTS);
    return (
      <span className="flex shrink-0 items-center gap-0.5" aria-hidden>
        {providerIds.map((providerId) => (
          <span key={providerId} data-child-thread-dot="">
            <ProviderGlyph
              providerId={providerId}
              provider={providerById.get(providerId) ?? null}
              className="size-3 [&_span]:size-2.5"
            />
          </span>
        ))}
      </span>
    );
  }
  return (
    <span className="flex shrink-0 items-center" aria-hidden>
      {visibleThreads.slice(0, MAX_CHILD_DOTS).map((thread, index) => (
        <span key={thread.id} data-child-thread-dot="" className={cn(index > 0 && "-ml-1")}>
          <Disc thread={thread} className="size-[9px] border-[1.5px] border-sidebar" />
        </span>
      ))}
    </span>
  );
}

export function ChildThreadBadge({
  threads,
  childrenByParent,
  expanded,
  controls,
  onToggle,
}: {
  threads: readonly PluginSidebarThread[];
  /** When given, descendants count toward the status rollup (not the count). */
  childrenByParent?: ReadonlyMap<string, readonly PluginSidebarThread[]>;
  expanded: boolean;
  controls: string;
  onToggle: () => void;
}) {
  const visibleThreads = threads.filter((thread) => !thread.isArchived);
  const count = visibleThreads.length;
  const isWorking = useWorkingForDisplay();
  const summary = childStatusSummary(
    childrenByParent ? childSubtree(visibleThreads, childrenByParent) : visibleThreads,
    isWorking,
  );
  const tooltip = `${count} child thread${count === 1 ? "" : "s"}${childStatusPhrase(summary)}`;

  return (
    <Tooltip label={tooltip} side="bottom">
      <button
        type="button"
        data-thread-control="child-badge"
        aria-label={tooltip}
        aria-expanded={expanded}
        aria-controls={controls}
        data-child-status={summary.dominant ?? undefined}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onToggle();
        }}
        className={cn(
          "pointer-events-auto flex h-5 shrink-0 items-center gap-1 rounded-full px-1.5 text-xs font-medium",
          "outline-none focus-visible:ring-1 focus-visible:ring-ring",
          childStatusBadgeClass(summary.dominant),
        )}
      >
        <ChildThreadDots threads={threads} />
        <span className="tabular-nums">{count}</span>
        {summary.dominant ? (
          <StatusGlyph
            indicator={childStatusIndicator(summary.dominant)}
            label={null}
            className="size-3 text-current"
          />
        ) : null}
        <Icon name={expanded ? "ChevronUp" : "ChevronDown"} className="size-3" aria-hidden />
      </button>
    </Tooltip>
  );
}

type ChildThreadListProps = {
  threads: readonly PluginSidebarThread[];
  id?: string;
  /** Without a manual choice, keep the active path and optional attention rows visible. */
  expansion?: ChildExpansion;
  /**
   * In the default view, also keep children with something to report: failed,
   * waiting on the user, unread, or working. The setting keeps its original
   * key; only its wording changed when it grew beyond running children.
   */
  showRunningChildrenWhenCollapsed?: boolean;
  /** The project of the thread these children hang from. */
  parentProjectId?: string | null;
  showProject?: boolean;
  showEnvironment?: boolean;
  compactAlways?: boolean;
  compactWhenWorking?: boolean;
} & InboxChildListInputs;

/**
 * Draws nothing while collapsed with no child to keep in view. The rows below
 * unmount then, so their disclosure state resets as it does when a card
 * leaves the list out.
 */
export function ChildThreadList(props: ChildThreadListProps) {
  const inputs = useInboxChildList(props);
  const { threads, childrenByParent, activeThreadId, expansion, showRunningChildrenWhenCollapsed = false } = inputs;
  const isWorking = useWorkingForDisplay();
  if (expansion === "collapsed") return null;
  const visibleThreads =
    expansion === "expanded"
      ? threads.filter((thread) => !thread.isArchived)
      : collapsedChildThreads(threads, childrenByParent, activeThreadId, showRunningChildrenWhenCollapsed, isWorking);
  if (visibleThreads.length === 0) return null;
  return <ChildThreadRows {...inputs} visibleThreads={visibleThreads} isWorking={isWorking} />;
}

function ChildThreadRows({
  childrenByParent,
  now,
  id,
  activeThreadId,
  showRunningChildrenWhenCollapsed = false,
  parentProjectId,
  showProject = true,
  showEnvironment = true,
  compactAlways = false,
  compactWhenWorking = false,
  onThreadOpen,
  visibleThreads,
  isWorking,
}: ReturnType<typeof useInboxChildList<ChildThreadListProps>> & {
  visibleThreads: readonly PluginSidebarThread[];
  isWorking: ThreadWorking;
}) {
  const disclosureId = useId();
  const { projects } = useSidebarThreads();
  const [iconRevision, setIconRevision] = useState(0);
  useRealtime(PROJECT_ICONS_CHANNEL, () => setIconRevision((revision) => revision + 1));
  const [descendantExpansion, setDescendantExpansion] = useState<ReadonlyMap<string, ChildExpansion>>(() => new Map());

  const toggleDescendants = (threadId: string) => {
    setDescendantExpansion((current) =>
      new Map(current).set(threadId, current.get(threadId) === "expanded" ? "collapsed" : "expanded"),
    );
  };

  const renderRows = (
    siblings: readonly PluginSidebarThread[],
    depth: number,
    ancestors: ReadonlySet<string>,
    siblingParentProjectId: string | null | undefined,
  ): ReactNode =>
    siblings.map((child) => {
      const path = new Set(ancestors).add(child.id);
      const descendants = (childrenByParent.get(child.id) ?? []).filter(
        (thread) => !thread.isArchived && !path.has(thread.id),
      );
      const expansion = descendantExpansion.get(child.id);
      const descendantsExpanded = expansion === "expanded";
      const visibleDescendants =
        expansion === undefined
          ? collapsedChildThreads(
              descendants,
              childrenByParent,
              activeThreadId,
              showRunningChildrenWhenCollapsed,
              isWorking,
            )
          : descendantsExpanded
            ? descendants
            : [];
      const descendantsId = `${disclosureId}-${child.id}`;
      const relation =
        depth === 1 ? "child" : depth === 2 ? "grandchild" : depth === 3 ? "great-grandchild" : "descendant";
      const descendantRelation = depth === 1 ? "grandchild" : depth === 2 ? "great-grandchild" : "descendant";
      const listLabel = depth === 1 ? "Grandchildren" : depth === 2 ? "Great-grandchildren" : "Descendants";
      const foreign = siblingParentProjectId != null && child.projectId !== siblingParentProjectId;
      const projectName = projects.find((project) => project.id === child.projectId)?.name ?? null;
      const working = isWorkingTree(child, descendants, childrenByParent, isWorking);
      return (
        <li key={child.id} className="list-none">
          <ChildThreadRow
            thread={child}
            relation={relation}
            now={now}
            isActive={child.id === activeThreadId}
            foreign={foreign}
            projectName={projectName}
            projectIconUrl={projectIconUrl(child.projectId, iconRevision)}
            showProject={showProject || foreign}
            showEnvironment={showEnvironment}
            working={working}
            compact={compactAlways || (compactWhenWorking && working)}
            onThreadOpen={onThreadOpen}
            disclosure={
              descendants.length > 0
                ? {
                    descendants,
                    childrenByParent,
                    relation: descendantRelation,
                    expanded: descendantsExpanded,
                    controls: descendantsId,
                    onToggle: () => toggleDescendants(child.id),
                  }
                : undefined
            }
          />
          {visibleDescendants.length > 0 ? (
            <ul
              id={descendantsId}
              aria-label={`${listLabel} of ${threadDisplayTitle(child)}`}
              data-grandchild-thread-list={depth === 1 ? "sidebar" : undefined}
              className="ml-3 mt-1 flex flex-col gap-1 border-l border-border pl-1"
            >
              {renderRows(visibleDescendants, depth + 1, path, child.projectId)}
            </ul>
          ) : null}
        </li>
      );
    });

  return (
    <ul
      id={id}
      aria-label="Child threads"
      data-child-thread-list="sidebar"
      onContextMenu={(event) => event.stopPropagation()}
      className="ml-4 mt-1 flex flex-col gap-1 border-l border-border pl-1"
    >
      {renderRows(visibleThreads, 1, new Set(), parentProjectId)}
    </ul>
  );
}
