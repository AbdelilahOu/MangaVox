import { createEffect, createMemo, createSignal, For, Show, untrack } from "solid-js";

import { Button } from "~/components/ui";

import {
  clampAndSnapSpeed,
  formatCompactSpeed,
  formatSpeedLabel,
  PLAYBACK_SPEEDS,
  prefersReducedMotion,
  SPEED_MAX,
  SPEED_MIN,
  SPEED_STEP,
  SPEED_TICKS,
  type PlaybackSpeed,
} from "./reader.helpers";

export interface SpeedSheetProps {
  open: boolean;
  speed: PlaybackSpeed;
  openerRef?: () => HTMLElement | null;
  onCommit: (speed: PlaybackSpeed) => void;
  onClose: () => void;
}

const TICK_SPACING_PX = 24;
const MAJOR_TICKS = new Set<number>(PLAYBACK_SPEEDS);

function clampRawSpeed(value: number): number {
  if (!Number.isFinite(value)) {
    return 1;
  }
  return Number(Math.min(SPEED_MAX, Math.max(SPEED_MIN, value)).toFixed(2));
}

export function SpeedSheet(props: SpeedSheetProps) {
  const [startingSpeed, setStartingSpeed] = createSignal<PlaybackSpeed>(1);
  const [previewSpeed, setPreviewSpeed] = createSignal<number>(1);
  const [isDragging, setIsDragging] = createSignal(false);
  const [reducedMotion, setReducedMotion] = createSignal(prefersReducedMotion());

  let sliderRef: HTMLDivElement | undefined;
  let dragging = false;
  let dragStartX = 0;
  let dragStartSpeed = 1;

  // Track prefers-reduced-motion media query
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

  // Capture startingSpeed and focus slider whenever the sheet opens
  createEffect(
    () => props.open,
    (open) => {
      if (!open) {
        dragging = false;
        setIsDragging(false);
        return;
      }

      const initial = clampAndSnapSpeed(untrack(() => props.speed));
      dragging = false;
      setStartingSpeed(initial);
      setPreviewSpeed(initial);
      setIsDragging(false);

      queueMicrotask(() => {
        sliderRef?.focus();
      });
    },
  );

  const restoreFocusToOpener = () => {
    const opener = props.openerRef?.();
    opener?.focus();
  };

  const handleDismiss = () => {
    dragging = false;
    setIsDragging(false);
    props.onClose();
    restoreFocusToOpener();
  };

  const handleCancel = () => {
    const initial = untrack(() => startingSpeed());
    dragging = false;
    setIsDragging(false);
    setPreviewSpeed(initial);
    props.onCommit(initial);
    props.onClose();
    restoreFocusToOpener();
  };

  // Global Escape handler while open
  createEffect(
    () => props.open,
    (open) => {
      if (!open || typeof window === "undefined") {
        return;
      }

      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          handleCancel();
        }
      };

      window.addEventListener("keydown", handleKeyDown);
      return () => {
        window.removeEventListener("keydown", handleKeyDown);
      };
    },
  );

  const commitSpeed = (next: number) => {
    const snapped = clampAndSnapSpeed(next);
    setPreviewSpeed(snapped);
    props.onCommit(snapped);
  };

  const handleStep = (delta: number) => {
    commitSpeed(previewSpeed() + delta);
  };

  const handleSliderKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      event.preventDefault();
      handleStep(SPEED_STEP);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      event.preventDefault();
      handleStep(-SPEED_STEP);
    } else if (event.key === "Home") {
      event.preventDefault();
      commitSpeed(SPEED_MIN);
    } else if (event.key === "End") {
      event.preventDefault();
      commitSpeed(SPEED_MAX);
    }
  };

  const handlePointerDown = (event: PointerEvent & { currentTarget: HTMLDivElement }) => {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragging = true;
    dragStartX = event.clientX;
    dragStartSpeed = untrack(() => previewSpeed());
    setIsDragging(true);
  };

  const handlePointerMove = (event: PointerEvent) => {
    if (!dragging) {
      return;
    }

    const deltaX = event.clientX - dragStartX;
    const speedDelta = -(deltaX / TICK_SPACING_PX) * SPEED_STEP;
    setPreviewSpeed(clampRawSpeed(dragStartSpeed + speedDelta));
  };

  const handlePointerUp = (event: PointerEvent & { currentTarget: HTMLDivElement }) => {
    if (!dragging) {
      return;
    }

    dragging = false;
    setIsDragging(false);
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    const snapped = clampAndSnapSpeed(untrack(() => previewSpeed()));
    setPreviewSpeed(snapped);
    props.onCommit(snapped);
  };

  const handlePointerCancel = (event: PointerEvent & { currentTarget: HTMLDivElement }) => {
    if (!dragging) {
      return;
    }

    dragging = false;
    setIsDragging(false);
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    const initial = untrack(() => startingSpeed());
    setPreviewSpeed(initial);
    props.onCommit(initial);
  };

  const isModified = createMemo(() => Math.abs(previewSpeed() - 1) > 0.001);
  const readoutLabel = createMemo(() => `${previewSpeed().toFixed(2)}x`);
  const trackTranslateX = createMemo(() => {
    const stepsFromMin = (previewSpeed() - SPEED_MIN) / SPEED_STEP;
    return -(stepsFromMin * TICK_SPACING_PX);
  });

  const canDecrease = createMemo(() => previewSpeed() > SPEED_MIN + 0.001);
  const canIncrease = createMemo(() => previewSpeed() < SPEED_MAX - 0.001);

  return (
    <Show when={props.open}>
      <div
        data-testid="speed-sheet-root"
        data-reduced-motion={reducedMotion() ? "true" : "false"}
        class="fixed inset-0 z-50 flex items-end justify-center p-3 sm:p-5"
      >
        {/* Backdrop */}
        <div
          data-testid="speed-sheet-backdrop"
          aria-hidden="true"
          class="fixed inset-0 bg-ink-950/75 backdrop-blur-xs transition-opacity duration-150"
          onClick={handleDismiss}
        />

        {/* Anchored bottom sheet */}
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Playback speed"
          data-testid="speed-sheet-dialog"
          data-state="open"
          data-reduced-motion={reducedMotion() ? "true" : "false"}
          class="mv-sheet-panel relative z-10 w-full max-w-md rounded-overlay border border-border-strong bg-surface-elevated p-5 text-foreground shadow-overlay"
        >
          {/* Sheet header */}
          <div class="flex items-center justify-between gap-2">
            <div>
              <h2 class="font-display text-sm font-semibold text-foreground">Playback Speed</h2>
              <p class="text-[11px] text-foreground-subtle">
                Drag ruler, use arrow keys, or pick a preset
              </p>
            </div>
            <div class="flex items-center gap-1.5">
              <Button variant="ghost" size="sm" onClick={handleCancel}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" onClick={handleDismiss}>
                Done
              </Button>
            </div>
          </div>

          {/* Live speed readout */}
          <div class="mt-4 flex flex-col items-center gap-1">
            <span
              data-testid="speed-sheet-readout"
              data-modified={isModified() ? "true" : "false"}
              class={`font-mono text-3xl font-bold tracking-tight transition-colors ${
                isModified() ? "text-bubble" : "text-foreground"
              }`}
            >
              {readoutLabel()}
            </span>
            <span class="text-[11px] text-foreground-subtle">
              {isDragging()
                ? "Release to snap & apply"
                : isModified()
                  ? "Custom narration speed"
                  : "Normal speed"}
            </span>
          </div>

          {/* Horizontal ruler scrubber + steppers */}
          <div class="mt-5 flex items-center gap-3">
            <Button
              variant="secondary"
              size="sm"
              aria-label="Decrease playback speed"
              disabled={!canDecrease()}
              class="size-9 shrink-0 rounded-full p-0 font-mono text-base"
              onClick={() => handleStep(-SPEED_STEP)}
            >
              −
            </Button>

            <div
              ref={(el) => {
                sliderRef = el;
              }}
              role="slider"
              tabindex={0}
              aria-label="Playback speed"
              aria-valuemin={SPEED_MIN}
              aria-valuemax={SPEED_MAX}
              aria-valuenow={previewSpeed()}
              aria-valuetext={formatSpeedLabel(previewSpeed())}
              data-testid="speed-ruler-slider"
              style={{ "touch-action": "pan-y" }}
              class="relative h-16 flex-1 cursor-grab overflow-hidden rounded-control border border-border bg-ink-950/90 select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:cursor-grabbing"
              onKeyDown={handleSliderKeyDown}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerCancel}
            >
              {/* Subtle edge fade masks */}
              <div
                aria-hidden="true"
                class="pointer-events-none absolute inset-y-0 left-0 z-10 w-8 bg-gradient-to-r from-ink-950 to-transparent"
              />
              <div
                aria-hidden="true"
                class="pointer-events-none absolute inset-y-0 right-0 z-10 w-8 bg-gradient-to-l from-ink-950 to-transparent"
              />

              {/* Fixed center hairline indicator */}
              <div
                aria-hidden="true"
                class="pointer-events-none absolute top-1.5 bottom-4 left-1/2 z-20 w-0.5 -translate-x-1/2 rounded-full bg-bubble shadow-[0_0_8px_var(--color-bubble)]"
              />

              {/* Sliding tick track */}
              <div
                data-testid="speed-ruler-track"
                data-dragging={isDragging() ? "true" : "false"}
                data-reduced-motion={reducedMotion() ? "true" : "false"}
                class="mv-ruler-track pointer-events-none absolute top-0 bottom-0 left-1/2 flex items-start"
                style={{
                  transform: `translate3d(${trackTranslateX()}px, 0, 0)`,
                }}
              >
                <For each={SPEED_TICKS}>
                  {(tick, index) => {
                    const isMajor = MAJOR_TICKS.has(tick);
                    const isCurrent = () => Math.abs(previewSpeed() - tick) < 0.025;
                    return (
                      <div
                        class="absolute top-0 flex -translate-x-1/2 flex-col items-center"
                        style={{ left: `${index() * TICK_SPACING_PX}px` }}
                      >
                        <div
                          class={`mt-3 w-px rounded-full transition-colors ${
                            isMajor ? "h-6" : "h-3.5 mt-4.5"
                          } ${
                            isCurrent()
                              ? "bg-bubble"
                              : isMajor
                                ? "bg-paper-200/75"
                                : "bg-border-strong"
                          }`}
                        />
                        <Show when={isMajor}>
                          <span
                            class={`mt-1.5 font-mono text-[10px] ${
                              isCurrent() ? "font-semibold text-bubble" : "text-foreground-subtle"
                            }`}
                          >
                            {formatCompactSpeed(tick)}
                          </span>
                        </Show>
                      </div>
                    );
                  }}
                </For>
              </div>
            </div>

            <Button
              variant="secondary"
              size="sm"
              aria-label="Increase playback speed"
              disabled={!canIncrease()}
              class="size-9 shrink-0 rounded-full p-0 font-mono text-base"
              onClick={() => handleStep(SPEED_STEP)}
            >
              +
            </Button>
          </div>

          {/* Quick-snap preset pills */}
          <div class="mt-4 grid grid-cols-4 gap-2" role="group" aria-label="Speed presets">
            <For each={PLAYBACK_SPEEDS}>
              {(preset) => {
                const isSelected = () => Math.abs(previewSpeed() - preset) < 0.001;
                return (
                  <Button
                    variant={isSelected() ? "primary" : "secondary"}
                    size="sm"
                    aria-pressed={isSelected() ? "true" : "false"}
                    class="font-mono"
                    onClick={() => commitSpeed(preset)}
                  >
                    {formatCompactSpeed(preset)}
                  </Button>
                );
              }}
            </For>
          </div>
        </div>
      </div>
    </Show>
  );
}
