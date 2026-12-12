import { useLayoutEffect, useRef, type ReactNode } from "react";
import "./swipe-to-settle.css";

const INTENT_DISTANCE = 10;
const RETURN_MS = 180;

export function SwipeToSettle({ children, onSettle }: { children: ReactNode; onSettle?: () => Promise<boolean> }) {
  const ref = useRef<HTMLDivElement>(null);
  const action = useRef(onSettle);
  useLayoutEffect(() => {
    action.current = onSettle;
  }, [onSettle]);
  const enabled = !!onSettle;

  useLayoutEffect(() => {
    const row = ref.current;
    if (!row || !enabled) return;
    return bindSwipe(row, () => action.current);
  }, [enabled]);

  return (
    <div ref={ref} data-swipe-row="">
      {children}
    </div>
  );
}

function bindSwipe(row: HTMLDivElement, getAction: () => (() => Promise<boolean>) | undefined) {
  const controller = new AbortController();
  const { signal } = controller;
  let touch: { id: number; x: number; y: number; width: number; dragging: boolean } | null = null;
  let clearTimer = 0;
  let ignoreTouchClickUntil = 0;
  let pending = false;
  let tracking: AbortController | undefined;

  function endTracking() {
    tracking?.abort();
    tracking = undefined;
  }
  function clear() {
    window.clearTimeout(clearTimer);
    delete row.dataset.swipePhase;
    row.style.removeProperty("--bb-settle-offset");
    row.style.removeProperty("--bb-settle-height");
  }
  function rollBack() {
    row.dataset.swipePhase = "return";
    row.style.setProperty("--bb-settle-offset", "0px");
    clearTimer = window.setTimeout(clear, RETURN_MS + 30);
  }
  function cancel() {
    endTracking();
    if (touch?.dragging) {
      ignoreTouchClickUntil = performance.now() + 600;
      rollBack();
    }
    touch = null;
  }
  function began(event: TouchEvent) {
    if (event.touches.length !== 1) return cancel();
    if (pending) return;
    ignoreTouchClickUntil = 0;
    const link = event.target instanceof Element && event.target.closest("a[data-sidebar-thread-id]");
    const panel = row.closest<HTMLElement>('[data-sidebar="panel"]');
    if (
      !link ||
      !row.contains(link) ||
      !panel ||
      panel.inert ||
      panel.dataset.state === "closed" ||
      panel.dataset.sidebarState === "collapsed"
    )
      return;
    const finger = event.changedTouches[0];
    clear();
    endTracking();
    tracking = new AbortController();
    // A second finger can land outside this row.
    document.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length > 1) cancel();
      },
      { capture: true, passive: true, signal: tracking.signal },
    );
    window.addEventListener("blur", cancel, { signal: tracking.signal });
    touch = {
      id: finger.identifier,
      x: finger.clientX,
      y: finger.clientY,
      width: row.getBoundingClientRect().width,
      dragging: false,
    };
  }
  function moved(event: TouchEvent) {
    if (!touch) return;
    if (event.touches.length !== 1 || !getAction() || row.closest('li[data-state="open"]')) return cancel();
    const finger = event.touches[0];
    if (finger.identifier !== touch.id) return cancel();
    const dx = finger.clientX - touch.x;
    const dy = Math.abs(finger.clientY - touch.y);
    if (!touch.dragging) {
      if (Math.max(Math.abs(dx), dy) < INTENT_DISTANCE) return;
      if (dx <= 0 || dx <= dy * 1.25 || !event.cancelable) return cancel();
      touch.dragging = true;
      row.style.setProperty("--bb-settle-height", row.getBoundingClientRect().height + "px");
      row.dataset.swipePhase = "drag";
    }
    if (event.cancelable) event.preventDefault();
    row.style.setProperty("--bb-settle-offset", Math.min(touch.width, Math.max(0, dx)) + "px");
  }
  function ended(event: TouchEvent) {
    endTracking();
    const current = touch;
    touch = null;
    if (!current?.dragging) return;
    ignoreTouchClickUntil = performance.now() + 600;
    if (event.cancelable) event.preventDefault();
    const finger = Array.from(event.changedTouches).find((t) => t.identifier === current.id);
    const settle = getAction();
    if (
      !finger ||
      event.touches.length ||
      !settle ||
      row.closest('li[data-state="open"]') ||
      Math.abs(row.getBoundingClientRect().width - current.width) > 1 ||
      finger.clientX - current.x <= current.width / 3
    )
      return rollBack();

    pending = true;
    row.dataset.swipePhase = "commit";
    row.style.setProperty("--bb-settle-offset", current.width + "px");
    // Settle in place. The lifecycle action owns validation, errors, and Undo.
    const restoreIfMounted = () => {
      pending = false;
      if (!signal.aborted && row.isConnected) rollBack();
    };
    void settle().then((success) => {
      if (!success) return restoreIfMounted();
      // Normally the shelf change unmounts the row. If it has already woken
      // again, give the list back its ordinary layout after the transition.
      if (!signal.aborted) clearTimer = window.setTimeout(restoreIfMounted, RETURN_MS + 100);
    }, restoreIfMounted);
  }
  row.addEventListener("touchstart", began, { signal, passive: true });
  row.addEventListener("touchmove", moved, { signal, passive: false });
  row.addEventListener("touchend", ended, { signal, passive: false });
  row.addEventListener("touchcancel", cancel, { signal });
  row.addEventListener("contextmenu", cancel, { signal, capture: true });
  row.addEventListener(
    "click",
    (event) => {
      if (event.detail !== 0 && (pending || performance.now() < ignoreTouchClickUntil)) {
        ignoreTouchClickUntil = 0;
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    { signal, capture: true },
  );
  return () => {
    controller.abort();
    endTracking();
    clear();
  };
}
