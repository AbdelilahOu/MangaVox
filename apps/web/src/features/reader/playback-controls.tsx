import { createMemo, For, Show } from "solid-js";

import {
  Button,
  Menu,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuTrigger,
  Separator,
} from "~/components/ui";

import {
  getEmotionBadgeMeta,
  PLAYBACK_SPEEDS,
  type PlaybackBubble,
  type PlaybackSpeed,
  type ReadingDirection,
  type WordTiming,
} from "./reader.helpers";

export interface PlaybackControlsProps {
  isPlaying: boolean;
  canPlay: boolean;
  hasPrevBubble: boolean;
  hasNextBubble: boolean;
  hasPrevPage: boolean;
  hasNextPage: boolean;
  currentPageNumber: number;
  totalPages: number;
  currentBubblePosition: number;
  totalBubbles: number;
  playbackSpeed: PlaybackSpeed;
  autoAdvance: boolean;
  readingDirection: ReadingDirection;
  isUpdatingDirection: boolean;
  activeBubble: PlaybackBubble | null;
  wordTimings: readonly WordTiming[];
  activeWordIndex: number;
  onTogglePlay: () => void;
  onPrevBubble: () => void;
  onNextBubble: () => void;
  onPrevPage: () => void;
  onNextPage: () => void;
  onChangeSpeed: (speed: PlaybackSpeed) => void;
  onToggleAutoAdvance: () => void;
  onToggleReadingDirection: () => void;
}

export function PlaybackControls(props: PlaybackControlsProps) {
  const speakerLabel = createMemo(() => {
    const bubble = props.activeBubble;
    if (!bubble) return null;
    if (bubble.isNarration) return "Narrator";
    return bubble.speakerName ?? "Unknown Speaker";
  });

  const emotionMeta = createMemo(() => {
    const bubble = props.activeBubble;
    if (!bubble) return null;
    return getEmotionBadgeMeta(bubble.emotion, bubble.isNarration);
  });

  const directionLabel = createMemo(() => (props.readingDirection === "rtl" ? "RTL" : "LTR"));
  const directionTitle = createMemo(() =>
    props.readingDirection === "rtl"
      ? "Right-to-Left (Manga). Click to switch to Left-to-Right."
      : "Left-to-Right (Western). Click to switch to Right-to-Left.",
  );

  return (
    <section
      aria-label="Synced playback controls"
      class="flex flex-col gap-3 rounded-overlay border border-border bg-surface p-4 shadow-panel"
    >
      {/* Active bubble caption strip */}
      <div
        aria-live="polite"
        class="flex min-h-14 flex-col justify-center gap-1.5 rounded-control border border-border/80 bg-surface-elevated/70 px-4 py-2.5"
      >
        <Show
          when={props.activeBubble}
          fallback={
            <p class="text-sm text-foreground-subtle">
              Select a speech bubble on the page or press Play to start synced playback.
            </p>
          }
        >
          {(bubble) => (
            <>
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-xs font-semibold tracking-wide text-foreground">
                  {speakerLabel()}
                </span>

                <Show when={emotionMeta()}>
                  {(meta) => (
                    <span
                      class={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${meta().badgeClass}`}
                    >
                      {meta().label}
                    </span>
                  )}
                </Show>

                <Show when={bubble().audio.status === "failed"}>
                  <span class="rounded-full border border-danger/40 bg-danger/10 px-2 py-0.5 text-[11px] font-medium text-danger">
                    Audio failed
                  </span>
                </Show>
                <Show when={bubble().audio.status === "pending"}>
                  <span class="rounded-full border border-bubble/40 bg-bubble/10 px-2 py-0.5 text-[11px] font-medium text-bubble">
                    Generating audio...
                  </span>
                </Show>
                <Show when={bubble().audio.status === "idle"}>
                  <span class="rounded-full border border-border bg-surface px-2 py-0.5 text-[11px] text-foreground-subtle">
                    No audio generated
                  </span>
                </Show>
              </div>

              <p class="text-sm leading-relaxed text-foreground-muted" data-testid="active-caption">
                <Show when={props.wordTimings.length > 0} fallback={bubble().text}>
                  <For each={props.wordTimings}>
                    {(entry, index) => {
                      const isCurrent = () => index() === props.activeWordIndex;
                      return (
                        <>
                          <span
                            data-active-word={isCurrent() ? "true" : "false"}
                            class={
                              isCurrent()
                                ? "rounded bg-bubble/25 px-0.5 font-semibold text-bubble transition-colors"
                                : "transition-colors"
                            }
                          >
                            {entry.word}
                          </span>
                          {index() < props.wordTimings.length - 1 ? " " : ""}
                        </>
                      );
                    }}
                  </For>
                </Show>
              </p>
            </>
          )}
        </Show>
      </div>

      {/* Transport & settings bar */}
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            aria-label="Previous page"
            disabled={!props.hasPrevPage}
            onClick={props.onPrevPage}
          >
            Prev Page
          </Button>
          <Button
            variant="secondary"
            size="sm"
            aria-label="Previous bubble"
            disabled={!props.hasPrevBubble}
            onClick={props.onPrevBubble}
          >
            Prev Bubble
          </Button>
          <Button
            variant="primary"
            size="md"
            aria-label={props.isPlaying ? "Pause playback" : "Play playback"}
            disabled={!props.canPlay}
            onClick={props.onTogglePlay}
          >
            {props.isPlaying ? "Pause" : "Play"}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            aria-label="Next bubble"
            disabled={!props.hasNextBubble}
            onClick={props.onNextBubble}
          >
            Next Bubble
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Next page"
            disabled={!props.hasNextPage}
            onClick={props.onNextPage}
          >
            Next Page
          </Button>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <span class="font-mono text-xs text-foreground-subtle">
            Page {props.totalPages > 0 ? props.currentPageNumber : 0}/{props.totalPages} · Bubble{" "}
            {props.currentBubblePosition}/{props.totalBubbles}
          </span>

          <Separator orientation="vertical" decorative class="hidden h-5 sm:block" />

          {/* Playback speed menu */}
          <Menu
            onAction={(value) => {
              const numeric = Number(value);
              const matched = PLAYBACK_SPEEDS.find((speed) => speed === numeric);
              if (matched !== undefined) {
                props.onChangeSpeed(matched);
              }
            }}
          >
            <MenuTrigger aria-label="Playback speed" class="h-8 px-2.5 font-mono text-xs">
              <span>{props.playbackSpeed}x</span>
              <span aria-hidden="true" class="text-[10px] text-foreground-subtle">
                ▾
              </span>
            </MenuTrigger>
            <MenuContent align="end" class="min-w-32">
              <MenuGroup>
                <MenuGroupLabel>Playback Speed</MenuGroupLabel>
                <For each={PLAYBACK_SPEEDS}>
                  {(speed) => (
                    <MenuItem value={String(speed)} label={`${speed}x`}>
                      <span class="font-mono">{speed}x</span>
                      <Show when={props.playbackSpeed === speed}>
                        <span class="ms-auto text-[11px] font-medium text-bubble">Active</span>
                      </Show>
                    </MenuItem>
                  )}
                </For>
              </MenuGroup>
            </MenuContent>
          </Menu>

          <Button
            variant={props.autoAdvance ? "secondary" : "ghost"}
            size="sm"
            aria-pressed={props.autoAdvance ? "true" : "false"}
            onClick={props.onToggleAutoAdvance}
          >
            Auto-Advance: {props.autoAdvance ? "On" : "Off"}
          </Button>

          <Button
            variant="secondary"
            size="sm"
            aria-label="Toggle reading direction"
            title={directionTitle()}
            disabled={props.isUpdatingDirection}
            onClick={props.onToggleReadingDirection}
            class="font-mono"
          >
            {props.isUpdatingDirection ? "Saving..." : directionLabel()}
          </Button>
        </div>
      </div>
    </section>
  );
}
