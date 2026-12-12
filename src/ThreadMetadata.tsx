import { OpenPortsIndicator } from "./OpenPorts";
import { useEnvironmentPullRequest } from "./bb-sdk";
import { Tooltip } from "./components/Tooltip";
import { cn } from "./lib/utils";
import { pullRequestStatusLabel, pullRequestToneClass } from "./pull-request-display";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { Icon } from "./components/Icon";

export function ThreadLocation({ thread }: { thread: PluginSidebarThread }) {
  const branchName = thread.environment?.branchName;
  if (branchName) {
    const isWorktree = thread.environment?.isWorktree === true;
    return (
      <Icon
        name={isWorktree ? "FolderGit" : "GitBranch"}
        aria-label={isWorktree ? "Worktree branch" : "Branch"}
        className="size-3 shrink-0 text-muted-foreground/60"
      />
    );
  }
  if (thread.host) {
    return (
      <span className="flex items-center" aria-label={`Machine: ${thread.host.name}`}>
        <Icon name="Computer" aria-hidden className="size-3 shrink-0 text-muted-foreground/60" />
        <span className="sr-only">{thread.host.name}</span>
      </span>
    );
  }
  return null;
}
function ThreadPullRequest({ environmentId }: { environmentId: string | null }) {
  const pullRequest = useEnvironmentPullRequest(environmentId);
  if (!pullRequest) return null;
  return (
    <Tooltip label={`${pullRequest.title}\n${pullRequestStatusLabel(pullRequest)}`} className="whitespace-pre-line">
      <a
        href={pullRequest.url}
        target="_blank"
        rel="noreferrer"
        onClick={(event) => event.stopPropagation()}
        className={cn(
          "pointer-events-auto relative shrink-0 font-mono hover:underline",
          pullRequestToneClass(pullRequest),
        )}
      >
        #{pullRequest.number}
      </a>
    </Tooltip>
  );
}

export function ThreadActivity({
  thread,
  showEnvironment,
  isVisible,
}: {
  thread: PluginSidebarThread;
  showEnvironment: boolean;
  isVisible: boolean;
}) {
  return (
    <>
      {showEnvironment ? <ThreadLocation thread={thread} /> : null}
      <OpenPortsIndicator thread={thread} />
      {thread.environment?.branchName && thread.host ? (
        <Icon
          name="Computer"
          aria-label={`Machine: ${thread.host.name}`}
          className="size-3 shrink-0 text-muted-foreground/60"
        />
      ) : null}
      {thread.activity.workflows > 0 ? <ActivityCount label="workflows" count={thread.activity.workflows} /> : null}
      {thread.activity.backgroundAgents > 0 ? (
        <ActivityCount label="background agents" count={thread.activity.backgroundAgents} />
      ) : null}
      {isVisible ? <ThreadPullRequest environmentId={thread.environment?.id ?? null} /> : null}
    </>
  );
}

function ActivityCount({ label, count }: { label: string; count: number }) {
  return (
    <span
      aria-label={`${count} ${label}`}
      className="shrink-0 rounded bg-muted px-1 font-mono text-2xs text-muted-foreground"
    >
      {count}
    </span>
  );
}
