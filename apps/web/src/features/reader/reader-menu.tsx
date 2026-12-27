import { createEffect, createMemo, createSignal, Show } from "solid-js";

import { Button } from "~/components/ui";

import {
  formatCompactSpeed,
  prefersReducedMotion,
  type PlaybackSpeed,
  type ReadingDirection,
} from "./reader.helpers";

export interface ReaderMenuProps {
  currentPageNumber: number;
  totalPages: number;
  currentBubblePosition: number;
  totalBubbles: number;
  isScriptOpen: boolean;
  readingDirection: ReadingDirection;
  isUpdatingDirection: boolean;
  playbackSpeed: PlaybackSpeed;
  autoAdvance: boolean;
  volumeId: string | null;
  onToggleScript: () => void;
  onToggleReadingDirection: () => void;
  onOpenSpeedSheet: (opener?: HTMLElement | null) => void;
  onToggleAutoAdvance: () => void;
}

const MENU_ID = "reader-quick-actions-menu";

const ROW_MOTION = [
  { openDelay: "0ms", closeDelay: "100ms", offsetY: "100px" },
  { openDelay: "40ms", closeDelay: "40ms", offsetY: "68px" },
  { openDelay: "80ms", closeDelay: "0ms", offsetY: "42px" },
  { openDelay: "140ms", closeDelay: "0ms", offsetY: "26px" },
] as const;

export function ReaderMenu(props: ReaderMenuProps) {
  const [isOpen, setIsOpen] = createSignal(false);
  const [reducedMotion, setReducedMotion] = createSignal(prefersReducedMotion());

  let triggerRef: HTMLButtonElement | undefined;

  createEffect(
    () => typeof window !== "undefined",
    (hasWindow) => {
      if (!hasWindow || typeof window.matchMedia !== "function") {
        return;
      }

      const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
      setReducedMotion(mediaQuery.matches);

      const handleChange = (event: MediaQueryListEvent) => {
        setReducedMotion(event.matches);
      };

      mediaQuery.addEventListener?.("change", handleChange);
      return () => {
        mediaQuery.removeEventListener?.("change", handleChange);
      };
    },
  );

  const closeMenu = (restoreFocus = false) => {
    setIsOpen(false);
    if (restoreFocus) {
      triggerRef?.focus();
    }
  };

  createEffect(
    () => isOpen(),
    (open) => {
      if (!open || typeof window === "undefined") {
        return;
      }

      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          closeMenu(true);
        }
      };

      window.addEventListener("keydown", handleKeyDown);
      return () => {
        window.removeEventListener("keydown", handleKeyDown);
      };
    },
  );

  const readoutText = createMemo(() => {
    const pageNum = props.totalPages > 0 ? props.currentPageNumber : 0;
    return `Page ${pageNum} of ${props.totalPages} · Bubble ${props.currentBubblePosition} of ${props.totalBubbles}`;
  });

  const directionLabel = createMemo(() => (props.readingDirection === "rtl" ? "RTL" : "LTR"));
  const rowTabIndex = createMemo(() => (isOpen() ? 0 : -1));

  const getRowStyle = (index: 0 | 1 | 2 | 3) => {
    const timing = ROW_MOTION[index];
    if (reducedMotion()) {
      return {
        "--mv-row-open-delay": "0ms",
        "--mv-row-close-delay": "0ms",
        "--mv-row-offset-y": "0px",
      };
    }
    return {
      "--mv-row-open-delay": timing.openDelay,
      "--mv-row-close-delay": timing.closeDelay,
      "--mv-row-offset-y": timing.offsetY,
    };
  };

  return (
    <div
      data-testid="reader-menu-root"
      data-state={isOpen() ? "open" : "closed"}
      data-reduced-motion={reducedMotion() ? "true" : "false"}
      class="pointer-events-none absolute inset-0 z-20"
    >
      {/* Click-outside backdrop */}
      <div
        data-testid="reader-menu-backdrop"
        aria-hidden={isOpen() ? "false" : "true"}
        class={`absolute inset-0 rounded-panel bg-ink-950/45 transition-opacity duration-150 ${
          isOpen() ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={() => closeMenu(false)}
      />

      {/* Anchored bottom-center page & bubble readout (never shifts when menu opens) */}
      <div
        data-testid="reader-page-readout"
        class="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full border border-border/80 bg-ink-950/85 px-3 py-1 font-mono text-[11px] font-medium whitespace-nowrap text-foreground-muted shadow-panel backdrop-blur-xs"
      >
        {readoutText()}
      </div>

      {/* Staggered upward-rising menu rows (open-ui snippets/130) */}
      <div
        id={MENU_ID}
        role="group"
        aria-label="Reader quick actions menu"
        aria-hidden={isOpen() ? "false" : "true"}
        data-testid="reader-quick-actions-menu"
        data-state={isOpen() ? "open" : "closed"}
        data-reduced-motion={reducedMotion() ? "true" : "false"}
        class={`absolute right-3 bottom-14 z-30 flex w-64 flex-col gap-2 ${
          isOpen() ? "pointer-events-auto" : "pointer-events-none"
        }`}
      >
        {/* Row 0: Accent / elevated top row — Script & Bubbles */}
        <div
          class="mv-menu-row"
          data-state={isOpen() ? "open" : "closed"}
          data-row-index="0"
          style={getRowStyle(0)}
        >
          <button
            type="button"
            tabindex={rowTabIndex()}
            aria-pressed={props.isScriptOpen ? "true" : "false"}
            class="flex w-full cursor-pointer items-center justify-between gap-3 rounded-overlay border border-accent/45 bg-accent-muted/95 px-3.5 py-2.5 text-left text-xs font-semibold text-foreground shadow-overlay backdrop-blur-xs transition-colors hover:border-accent hover:bg-accent-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            onClick={() => {
              props.onToggleScript();
              closeMenu(false);
            }}
          >
            <span>Script &amp; Bubbles</span>
            <span class="rounded-full bg-ink-950/60 px-2 py-0.5 font-mono text-[10px] font-medium text-paper-200">
              {props.isScriptOpen ? "Shown" : "Hidden"}
            </span>
          </button>
        </div>

        {/* Row 1: Reading Direction */}
        <div
          class="mv-menu-row"
          data-state={isOpen() ? "open" : "closed"}
          data-row-index="1"
          style={getRowStyle(1)}
        >
          <button
            type="button"
            tabindex={rowTabIndex()}
            disabled={props.isUpdatingDirection}
            class="flex w-full cursor-pointer items-center justify-between gap-3 rounded-overlay border border-border-strong bg-surface-elevated/95 px-3.5 py-2.5 text-left text-xs font-medium text-foreground shadow-overlay backdrop-blur-xs transition-colors hover:border-paper-400/50 hover:bg-ink-700/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
            onClick={() => {
              props.onToggleReadingDirection();
              closeMenu(false);
            }}
          >
            <span>Reading Direction</span>
            <span class="rounded-panel border border-border bg-surface px-2 py-0.5 font-mono text-[11px] text-foreground-muted">
              {props.isUpdatingDirection ? "Saving..." : directionLabel()}
            </span>
          </button>
        </div>

        {/* Row 2: Playback Speed (opens Spotify-inspired Speed Sheet) */}
        <div
          class="mv-menu-row"
          data-state={isOpen() ? "open" : "closed"}
          data-row-index="2"
          style={getRowStyle(2)}
        >
          <button
            type="button"
            tabindex={rowTabIndex()}
            class="flex w-full cursor-pointer items-center justify-between gap-3 rounded-overlay border border-border-strong bg-surface-elevated/95 px-3.5 py-2.5 text-left text-xs font-medium text-foreground shadow-overlay backdrop-blur-xs transition-colors hover:border-paper-400/50 hover:bg-ink-700/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            onClick={() => {
              closeMenu(false);
              props.onOpenSpeedSheet(triggerRef);
            }}
          >
            <span>Playback Speed</span>
            <span
              class={`rounded-panel border border-border bg-surface px-2 py-0.5 font-mono text-[11px] ${
                props.playbackSpeed !== 1 ? "text-bubble" : "text-foreground-muted"
              }`}
            >
              {formatCompactSpeed(props.playbackSpeed)}
            </span>
          </button>
        </div>

        {/* Row 3: Compact 4-action strip */}
        <div
          class="mv-menu-row"
          data-state={isOpen() ? "open" : "closed"}
          data-row-index="3"
          style={getRowStyle(3)}
        >
          <div class="grid grid-cols-4 gap-1.5 rounded-overlay border border-border-strong bg-surface-elevated/95 p-1.5 shadow-overlay backdrop-blur-xs">
            <button
              type="button"
              tabindex={rowTabIndex()}
              aria-label="Toggle auto-advance"
              aria-pressed={props.autoAdvance ? "true" : "false"}
              class={`flex cursor-pointer flex-col items-center justify-center rounded-control px-1.5 py-2 text-[10px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                props.autoAdvance
                  ? "bg-bubble/15 text-bubble"
                  : "text-foreground-muted hover:bg-ink-700/70 hover:text-foreground"
              }`}
              onClick={() => {
                props.onToggleAutoAdvance();
                closeMenu(false);
              }}
            >
              <span aria-hidden="true" class="font-mono text-xs">
                {props.autoAdvance ? "ON" : "OFF"}
              </span>
              <span class="mt-0.5 truncate">Auto</span>
            </button>

            <Show
              when={props.volumeId}
              fallback={
                <span class="flex flex-col items-center justify-center rounded-control px-1.5 py-2 text-[10px] font-medium text-foreground-subtle opacity-50">
                  <span aria-hidden="true" class="text-xs">
                    ♪
                  </span>
                  <span class="mt-0.5 truncate">Voices</span>
                </span>
              }
            >
              {(volumeId) => (
                <a
                  href={`/volumes/${volumeId()}/voices`}
                  tabindex={rowTabIndex()}
                  aria-label="Cast Voices"
                  class="flex flex-col items-center justify-center rounded-control px-1.5 py-2 text-[10px] font-medium text-foreground-muted transition-colors hover:bg-ink-700/70 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  onClick={() => closeMenu(false)}
                >
                  <span aria-hidden="true" class="text-xs">
                    ♪
                  </span>
                  <span class="mt-0.5 truncate">Voices</span>
                </a>
              )}
            </Show>

            <a
              href="/dashboard"
              tabindex={rowTabIndex()}
              aria-label="Library"
              class="flex flex-col items-center justify-center rounded-control px-1.5 py-2 text-[10px] font-medium text-foreground-muted transition-colors hover:bg-ink-700/70 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              onClick={() => closeMenu(false)}
            >
              <span aria-hidden="true" class="text-xs">
                ▤
              </span>
              <span class="mt-0.5 truncate">Library</span>
            </a>

            <button
              type="button"
              tabindex={rowTabIndex()}
              aria-label="Close reader quick actions"
              class="flex cursor-pointer flex-col items-center justify-center rounded-control px-1.5 py-2 text-[10px] font-medium text-foreground-muted transition-colors hover:bg-ink-700/70 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              onClick={() => closeMenu(true)}
            >
              <span aria-hidden="true" class="text-xs">
                ✕
              </span>
              <span class="mt-0.5 truncate">Close</span>
            </button>
          </div>
        </div>
      </div>

      {/* Compact corner trigger button anchored bottom-right */}
      <div class="pointer-events-auto absolute right-3 bottom-3 z-30">
        <Button
          ref={(el) => {
            triggerRef = el;
          }}
          variant="secondary"
          size="sm"
          aria-expanded={isOpen() ? "true" : "false"}
          aria-controls={MENU_ID}
          aria-label="Reader quick actions"
          class="size-9 rounded-full border-border-strong bg-ink-950/90 p-0 shadow-panel backdrop-blur-xs hover:bg-surface-elevated"
          onClick={() => setIsOpen((open) => !open)}
        >
          <span aria-hidden="true" class="font-mono text-sm leading-none">
            {isOpen() ? "✕" : "☰"}
          </span>
        </Button>
      </div>
    </div>
  );
}
