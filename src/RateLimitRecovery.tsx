import { createContext, useContext, useId, useRef, useState, type RefObject } from "react";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { useLimitActions, useThreadLimit } from "./RateLimits";
import { limitStatus, limitTime } from "./rate-limit-labels";
import { Popover, PopoverAnchor, PopoverContent } from "./components/Popover";
import { Icon } from "./components/Icon";
import { Tooltip } from "./components/Tooltip";
import { cn } from "./lib/utils";

// The row menu can trigger the same action on touch devices. Each row
// provides its own ref so a parent's menu can never target a child.
export const LimitButtonContext = createContext<RefObject<HTMLButtonElement | null> | null>(null);

export function RateLimitRecovery({ thread }: { thread: PluginSidebarThread }) {
  const limit = useThreadLimit(thread);
  const actions = useLimitActions();
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [time, setTime] = useState("");
  const localButton = useRef<HTMLButtonElement>(null);
  const button = useContext(LimitButtonContext) ?? localButton;
  if (!limit || !actions) return null;
  const pending = actions.pending.has(thread.id);
  const held = pending || open;
  const actionLabel = limit.scheduled
    ? "Cancel scheduled Continue"
    : limit.resetsAt === null
      ? "Schedule…"
      : limit.resetsAt > Date.now()
        ? `Continue at ${limitTime(limit.resetsAt, limit.timeZone)}`
        : "Continue now";
  const accessibleLabel = limit.scheduled
    ? `${actionLabel} for ${thread.displayTitle}`
    : `${pending ? "Scheduling…" : actionLabel} for ${thread.displayTitle}`;
  const hint = limit.scheduled
    ? `Continue scheduled for ${limitTime(limit.scheduled.sendAt, limit.timeZone)}. Cancel the scheduled message.`
    : limit.resetsAt === null
      ? "Provider limit reached. Choose when to continue."
      : limit.resetsAt > Date.now()
        ? `Limit resets at ${limitTime(limit.resetsAt, limit.timeZone)}${limit.timeZone ? ` (${limit.timeZone})` : ""}. Schedule Continue just after the reset.`
        : "The reported reset time has passed. Continue this thread.";
  const schedule = async (sendAt?: number) => {
    if (await actions.schedule(thread.id, sendAt)) setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <span
          data-limit-control=""
          className={cn(
            "group/limit pointer-events-auto relative inline-grid shrink-0 items-center",
            limit.scheduled?.failed
              ? "text-[color:var(--bb-sidebar-tone-error)]"
              : "text-[color:var(--bb-sidebar-tone-pending)]",
          )}
        >
          <span role="status" aria-live="polite" className="sr-only">
            {limitStatus(limit)}
          </span>
          <Tooltip label={hint}>
            <button
              ref={button}
              data-limit-action={actionLabel}
              type="button"
              aria-disabled={pending}
              aria-busy={pending}
              aria-label={accessibleLabel}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                if (pending) return;
                if (limit.scheduled) void actions.cancel(thread.id, limit.scheduled.id);
                else if (limit.resetsAt !== null) void schedule();
                else setOpen(true);
              }}
              className={cn(
                "pointer-events-none col-start-1 row-start-1 flex size-5 items-center justify-center rounded-sm opacity-0 transition-opacity duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring motion-reduce:transition-none",
                "group-hover/card:pointer-events-auto group-hover/card:opacity-100 group-hover/slim:pointer-events-auto group-hover/slim:opacity-100 group-hover/limit:pointer-events-auto group-hover/limit:opacity-100 group-focus-within/limit:pointer-events-auto group-focus-within/limit:opacity-100",
                held && "pointer-events-auto opacity-100",
              )}
            >
              <Icon
                name={pending ? "Loading" : limit.scheduled ? "CircleX" : "Clock"}
                className={cn("size-3.5 shrink-0", pending && "animate-spin motion-reduce:animate-none")}
              />
            </button>
          </Tooltip>
        </span>
      </PopoverAnchor>
      <PopoverContent
        className="w-64 p-3"
        align="end"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          button.current?.focus();
        }}
      >
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const at = new Date(time).getTime();
            if (Number.isFinite(at)) void schedule(at);
          }}
        >
          <label htmlFor={inputId} className="text-xs font-medium">
            Continue at a time on this device
          </label>
          <input
            id={inputId}
            type="datetime-local"
            required
            value={time}
            onChange={(event) => setTime(event.target.value)}
            className="w-full rounded border bg-background p-1 text-xs"
          />
          <button
            type="submit"
            disabled={pending || !time}
            className="rounded-sm text-xs text-primary hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
          >
            {pending ? "Scheduling…" : "Schedule Continue"}
          </button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
