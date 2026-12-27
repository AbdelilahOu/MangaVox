import type { JSX } from "@solidjs/web";
import { createMemo, For, Show } from "solid-js";

import { Button } from "~/components/ui";

import { normalizedBoxToSvgRect, type PlaybackBubble, type PlaybackPage } from "./reader.helpers";

export interface PageCanvasProps {
  page: PlaybackPage | null;
  activePanelId: string | null;
  activeBubbleId: string | null;
  isPlaying: boolean;
  retryingPageId: string | null;
  onSelectBubble: (bubbleId: string) => void;
  onRetryPageParse: (pageId: string) => void;
  viewportOverlay?: JSX.Element;
}

function getBubbleAriaLabel(bubble: PlaybackBubble): string {
  const speaker = bubble.isNarration ? "Narrator" : (bubble.speakerName ?? "Speaker");
  const preview = bubble.text.length > 60 ? `${bubble.text.slice(0, 60)}…` : bubble.text;
  return `${speaker}: ${preview}`;
}

export function PageCanvas(props: PageCanvasProps) {
  const aspectRatioStyle = createMemo(() => {
    const page = props.page;
    if (page?.width && page?.height) {
      return `${page.width} / ${page.height}`;
    }
    return "7 / 10";
  });

  const isRetryingThisPage = createMemo(
    () => props.page !== null && props.retryingPageId === props.page.id,
  );

  return (
    <div
      class={`relative flex flex-1 flex-col items-center justify-center gap-3 ${
        props.viewportOverlay ? "pb-14" : ""
      }`}
    >
      <Show
        when={props.page}
        fallback={
          <div class="flex min-h-80 w-full items-center justify-center rounded-overlay border border-dashed border-border bg-surface p-8 text-center text-sm text-foreground-subtle">
            No pages found in this chapter.
          </div>
        }
      >
        {(page) => (
          <>
            <Show when={page().status === "failed"}>
              <div
                role="alert"
                class="flex w-full max-w-2xl flex-col gap-3 rounded-control border border-danger/45 bg-danger/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div class="space-y-0.5">
                  <p class="text-sm font-semibold text-danger">
                    Page {page().pageNumber} vision parse failed
                  </p>
                  <p class="text-xs text-foreground-muted">
                    {page().errorMessage ??
                      "We could not extract panels or speech bubbles from this page."}
                  </p>
                </div>
                <Button
                  variant="danger"
                  size="sm"
                  disabled={isRetryingThisPage()}
                  onClick={() => props.onRetryPageParse(page().id)}
                >
                  {isRetryingThisPage() ? "Retrying Parse..." : "Retry Page Parse"}
                </Button>
              </div>
            </Show>

            <Show when={page().status === "parsing" || page().status === "uploaded"}>
              <div
                role="status"
                class="inline-flex items-center gap-2 rounded-full border border-bubble/35 bg-bubble/10 px-3 py-1 text-xs font-medium text-bubble"
              >
                <span aria-hidden="true" class="size-1.5 animate-pulse rounded-full bg-bubble" />
                <span>Parsing page {page().pageNumber} panels and speech bubbles...</span>
              </div>
            </Show>

            <div
              class="relative mx-auto w-full max-w-2xl overflow-hidden rounded-panel border border-border bg-ink-950 shadow-panel"
              style={{ "aspect-ratio": aspectRatioStyle() }}
            >
              <img
                src={page().imageUrl}
                alt={`Manga page ${page().pageNumber}`}
                class="block size-full object-contain select-none"
                draggable={false}
              />

              <svg
                viewBox="0 0 1000 1000"
                preserveAspectRatio="none"
                class="pointer-events-none absolute inset-0 size-full"
                aria-label={`Page ${page().pageNumber} speech bubble overlays`}
              >
                <defs>
                  <filter id="mangavox-bubble-glow" x="-15%" y="-15%" width="130%" height="130%">
                    <feDropShadow
                      dx="0"
                      dy="0"
                      stdDeviation="7"
                      flood-color="var(--color-bubble)"
                      flood-opacity="0.85"
                    />
                  </filter>
                </defs>

                {/* Panel outlines with subtle active panel emphasis */}
                <For each={page().panels}>
                  {(panel) => {
                    const rect = () => normalizedBoxToSvgRect(panel.box);
                    const isActivePanel = () => props.activePanelId === panel.id;

                    return (
                      <rect
                        x={rect().x}
                        y={rect().y}
                        width={rect().width}
                        height={rect().height}
                        rx="6"
                        ry="6"
                        data-panel-id={panel.id}
                        data-active={isActivePanel() ? "true" : "false"}
                        fill={isActivePanel() ? "var(--color-paper-50)" : "none"}
                        fill-opacity={isActivePanel() ? "0.05" : "0"}
                        stroke={isActivePanel() ? "var(--color-paper-200)" : "var(--color-ink-600)"}
                        stroke-opacity={isActivePanel() ? "0.5" : "0.25"}
                        stroke-width={isActivePanel() ? "3" : "1.5"}
                        vector-effect="non-scaling-stroke"
                      />
                    );
                  }}
                </For>

                {/* Clickable speech bubble overlays */}
                <For each={page().panels}>
                  {(panel) => (
                    <For each={panel.bubbles}>
                      {(bubble) => {
                        const rect = () => normalizedBoxToSvgRect(bubble.box);
                        const isActiveBubble = () => props.activeBubbleId === bubble.id;
                        const isFailedAudio = () => bubble.audio.status === "failed";

                        return (
                          <rect
                            x={rect().x}
                            y={rect().y}
                            width={rect().width}
                            height={rect().height}
                            rx="10"
                            ry="10"
                            role="button"
                            tabindex={0}
                            aria-label={getBubbleAriaLabel(bubble)}
                            aria-pressed={isActiveBubble() ? "true" : "false"}
                            data-bubble-id={bubble.id}
                            data-active={isActiveBubble() ? "true" : "false"}
                            data-playing={isActiveBubble() && props.isPlaying ? "true" : "false"}
                            class="pointer-events-auto cursor-pointer outline-none transition-opacity"
                            fill={
                              isActiveBubble()
                                ? "var(--color-bubble)"
                                : isFailedAudio()
                                  ? "var(--color-danger)"
                                  : "var(--color-paper-50)"
                            }
                            fill-opacity={
                              isActiveBubble() ? "0.2" : isFailedAudio() ? "0.12" : "0.04"
                            }
                            stroke={
                              isActiveBubble()
                                ? "var(--color-bubble)"
                                : isFailedAudio()
                                  ? "var(--color-danger)"
                                  : "var(--color-paper-200)"
                            }
                            stroke-opacity={isActiveBubble() ? "1" : "0.45"}
                            stroke-width={isActiveBubble() ? "5" : "2"}
                            stroke-dasharray={isActiveBubble() ? undefined : "6 4"}
                            filter={isActiveBubble() ? "url(#mangavox-bubble-glow)" : undefined}
                            vector-effect="non-scaling-stroke"
                            onClick={() => props.onSelectBubble(bubble.id)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                props.onSelectBubble(bubble.id);
                              }
                            }}
                          />
                        );
                      }}
                    </For>
                  )}
                </For>
              </svg>
            </div>
          </>
        )}
      </Show>
      {props.viewportOverlay}
    </div>
  );
}
