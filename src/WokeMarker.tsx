import { Icon } from "./components/Icon";

/** Opening the thread acknowledges its wake. Retain the separate keyboard action. */
export function WokeMarker({ onDismiss }: { onDismiss: () => void }) {
  return (
    <button
      type="button"
      aria-label="Dismiss Woke marker"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onDismiss();
      }}
      className="sr-only focus-visible:not-sr-only focus-visible:pointer-events-auto focus-visible:ring-1 focus-visible:ring-ring"
    >
      <Icon name="Check" aria-hidden className="size-3.5" />
    </button>
  );
}
