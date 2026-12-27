import {
  createEffect,
  createMemo,
  createSignal,
  For,
  Loading,
  Match,
  Show,
  Switch,
} from "solid-js";

import { Button, Separator } from "~/components/ui";

import { PageCanvas } from "./page-canvas";
import { PlaybackControls } from "./playback-controls";
import {
  findActiveWordIndex,
  flattenChapterBubbles,
  getEmotionBadgeMeta,
  hasPendingReaderWork,
  resolveDirectionStep,
  type PlaybackBubble,
  type PlaybackSpeed,
  type ReadingDirection,
} from "./reader.helpers";
import { ReaderMenu } from "./reader-menu";
import {
  useBubbleTimingQuery,
  useChapterPlaybackQuery,
  useRetryBubbleAudioMutation,
  useRetryPageParseMutation,
  useUpdateReadingDirectionMutation,
} from "./reader.queries";
import { SpeedSheet } from "./speed-sheet";

export interface ReaderScreenProps {
  chapterId: string;
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return fallback;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tagName = target.tagName;
  return (
    tagName === "INPUT" ||
    tagName === "TEXTAREA" ||
    tagName === "SELECT" ||
    target.isContentEditable
  );
}

export function ReaderScreen(props: ReaderScreenProps) {
  const chapterId = () => props.chapterId;

  const manifestQuery = useChapterPlaybackQuery(chapterId);
  const updateDirectionMutation = useUpdateReadingDirectionMutation(chapterId);
  const retryPageParseMutation = useRetryPageParseMutation(chapterId);
  const retryBubbleAudioMutation = useRetryBubbleAudioMutation(chapterId);

  const [selectedPageIndex, setSelectedPageIndex] = createSignal(0);
  const [selectedBubbleId, setSelectedBubbleId] = createSignal<string | null>(null);
  const [isPlaying, setIsPlaying] = createSignal(false);
  const [playbackSpeed, setPlaybackSpeed] = createSignal<PlaybackSpeed>(1);
  const [autoAdvance, setAutoAdvance] = createSignal(true);
  const [currentTimeMs, setCurrentTimeMs] = createSignal(0);
  const [isScriptOpen, setIsScriptOpen] = createSignal(true);
  const [isSpeedSheetOpen, setIsSpeedSheetOpen] = createSignal(false);
  const [speedSheetOpener, setSpeedSheetOpener] = createSignal<HTMLElement | null>(null);
  const [actionError, setActionError] = createSignal<string | null>(null);
  const [retryingPageId, setRetryingPageId] = createSignal<string | null>(null);
  const [retryingBubbleId, setRetryingBubbleId] = createSignal<string | null>(null);

  const [audioElement, setAudioElement] = createSignal<HTMLAudioElement | null>(null);
  let lastAudioSrc: string | null = null;

  const manifest = createMemo(() =>
    manifestQuery.status === "success" ? manifestQuery.data : undefined,
  );
  const pages = createMemo(() => manifest()?.pages ?? []);
  const queue = createMemo(() => {
    const data = manifest();
    return data ? flattenChapterBubbles(data) : [];
  });
  const isPolling = createMemo(() => hasPendingReaderWork(manifest()));

  const activePageIndex = createMemo(() => {
    const pageCount = pages().length;
    if (pageCount === 0) return 0;
    const raw = selectedPageIndex();
    return raw >= pageCount ? pageCount - 1 : Math.max(0, raw);
  });

  const activeQueueItem = createMemo(() => {
    const items = queue();
    if (items.length === 0) return null;

    const chosenId = selectedBubbleId();
    if (chosenId) {
      const matched = items.find((item) => item.bubble.id === chosenId);
      if (matched) return matched;
    }

    const pageIdx = activePageIndex();
    return items.find((item) => item.pageIndex === pageIdx) ?? items[0] ?? null;
  });

  const activeBubbleId = createMemo(() => activeQueueItem()?.bubble.id ?? null);

  const currentPage = createMemo(() => pages()[activePageIndex()] ?? null);

  const currentPageBubbles = createMemo<PlaybackBubble[]>(() => {
    const page = currentPage();
    if (!page) return [];
    const list: PlaybackBubble[] = [];
    for (const panel of page.panels) {
      for (const bubble of panel.bubbles) {
        list.push(bubble);
      }
    }
    return list;
  });

  const activeBubble = createMemo(() => activeQueueItem()?.bubble ?? null);
  const activePanelId = createMemo(() => activeBubble()?.panelId ?? null);

  const timingQuery = useBubbleTimingQuery(() => activeBubble()?.audio.timingUrl ?? null);
  const wordTimings = createMemo(() =>
    timingQuery.status === "success" ? (timingQuery.data?.wordTimings ?? []) : [],
  );
  const activeWordIndex = createMemo(() => findActiveWordIndex(wordTimings(), currentTimeMs()));

  const readingDirection = createMemo<ReadingDirection>(
    () => manifest()?.volume.readingDirection ?? "rtl",
  );

  const canPlay = createMemo(() => {
    const bubble = activeBubble();
    return (
      Boolean(bubble?.audio.audioUrl) || queue().some((item) => Boolean(item.bubble.audio.audioUrl))
    );
  });

  const hasPrevBubble = createMemo(() => {
    const item = activeQueueItem();
    return item !== null && item.index > 0;
  });

  const hasNextBubble = createMemo(() => {
    const item = activeQueueItem();
    return item !== null && item.index < queue().length - 1;
  });

  const hasPrevPage = createMemo(() => activePageIndex() > 0);
  const hasNextPage = createMemo(() => activePageIndex() < pages().length - 1);

  const selectQueueIndex = (index: number, keepPlaying?: boolean) => {
    const items = queue();
    const target = items[index];
    if (!target) {
      return;
    }
    setSelectedPageIndex(target.pageIndex);
    setSelectedBubbleId(target.bubble.id);
    setCurrentTimeMs(0);
    if (keepPlaying !== undefined) {
      setIsPlaying(keepPlaying);
    }
  };

  const handleSelectBubble = (bubbleId: string) => {
    const target = queue().find((item) => item.bubble.id === bubbleId);
    if (!target) {
      return;
    }
    setSelectedPageIndex(target.pageIndex);
    setSelectedBubbleId(target.bubble.id);
    setCurrentTimeMs(0);
    if (target.bubble.audio.audioUrl) {
      setIsPlaying(true);
    }
  };

  const handleStepBubble = (delta: -1 | 1) => {
    const items = queue();
    if (items.length === 0) {
      if (delta > 0 && hasNextPage()) {
        setSelectedPageIndex(activePageIndex() + 1);
      } else if (delta < 0 && hasPrevPage()) {
        setSelectedPageIndex(activePageIndex() - 1);
      }
      return;
    }

    const current = activeQueueItem();
    if (!current) {
      selectQueueIndex(delta > 0 ? 0 : items.length - 1);
      return;
    }

    const nextIndex = current.index + delta;
    if (nextIndex >= 0 && nextIndex < items.length) {
      selectQueueIndex(nextIndex);
    }
  };

  const handleSelectPage = (nextPageIndex: number) => {
    const pageList = pages();
    if (nextPageIndex < 0 || nextPageIndex >= pageList.length) {
      return;
    }
    setSelectedPageIndex(nextPageIndex);
    setCurrentTimeMs(0);
    const firstBubbleOnPage = queue().find((item) => item.pageIndex === nextPageIndex);
    setSelectedBubbleId(firstBubbleOnPage?.bubble.id ?? null);
  };

  const handleTogglePlay = () => {
    if (isPlaying()) {
      setIsPlaying(false);
      return;
    }

    const current = activeBubble();
    if (current?.audio.audioUrl) {
      setIsPlaying(true);
      return;
    }

    const firstPlayable = queue().find((item) => Boolean(item.bubble.audio.audioUrl));
    if (firstPlayable) {
      selectQueueIndex(firstPlayable.index, true);
    }
  };

  // Sync HTMLAudioElement src, playbackRate, and play/pause state.
  createEffect(
    () => ({
      audio: audioElement(),
      audioUrl: activeBubble()?.audio.audioUrl ?? null,
      playing: isPlaying(),
      speed: playbackSpeed(),
    }),
    (state) => {
      const audio = state.audio;
      if (!audio) {
        return;
      }

      audio.playbackRate = state.speed;

      if (!state.audioUrl) {
        if (lastAudioSrc !== null) {
          audio.pause();
          audio.removeAttribute("src");
          lastAudioSrc = null;
        }
        return;
      }

      if (lastAudioSrc !== state.audioUrl) {
        audio.src = state.audioUrl;
        audio.currentTime = 0;
        lastAudioSrc = state.audioUrl;
      }

      if (state.playing) {
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === "function") {
          playPromise.catch(() => {
            setIsPlaying(false);
          });
        }
      } else {
        audio.pause();
      }
    },
  );

  // Keyboard shortcuts: Space (play/pause), ArrowLeft/ArrowRight (RTL/LTR-aware step).
  createEffect(
    () => readingDirection(),
    (direction) => {
      if (typeof window === "undefined") {
        return;
      }

      const handleKeyDown = (event: KeyboardEvent) => {
        if (
          event.defaultPrevented ||
          isSpeedSheetOpen() ||
          event.metaKey ||
          event.ctrlKey ||
          event.altKey ||
          isEditableTarget(event.target)
        ) {
          return;
        }

        if (event.key === " " || event.code === "Space") {
          event.preventDefault();
          handleTogglePlay();
          return;
        }

        const step = resolveDirectionStep(event.key, direction);
        if (step !== 0) {
          event.preventDefault();
          handleStepBubble(step);
        }
      };

      window.addEventListener("keydown", handleKeyDown);
      return () => {
        window.removeEventListener("keydown", handleKeyDown);
      };
    },
  );

  const handleAudioEnded = () => {
    if (!autoAdvance()) {
      setIsPlaying(false);
      return;
    }

    const items = queue();
    const current = activeQueueItem();
    if (!current) {
      setIsPlaying(false);
      return;
    }

    // Find next bubble in reading order that has playable audio (or step to immediate next).
    const nextPlayable = items
      .slice(current.index + 1)
      .find((item) => Boolean(item.bubble.audio.audioUrl));
    if (nextPlayable) {
      selectQueueIndex(nextPlayable.index, true);
      return;
    }

    setIsPlaying(false);
  };

  const handleToggleReadingDirection = async () => {
    const data = manifest();
    if (!data) {
      return;
    }

    const nextDirection: ReadingDirection = data.volume.readingDirection === "rtl" ? "ltr" : "rtl";
    setActionError(null);
    try {
      await updateDirectionMutation.mutate({
        volumeId: data.volume.id,
        readingDirection: nextDirection,
      });
    } catch (error) {
      setActionError(getErrorMessage(error, "Failed to update reading direction."));
    }
  };

  const handleRetryPageParse = async (pageId: string) => {
    setActionError(null);
    setRetryingPageId(pageId);
    try {
      await retryPageParseMutation.mutate({ pageId });
    } catch (error) {
      setActionError(getErrorMessage(error, "Failed to retry page vision parse."));
    } finally {
      setRetryingPageId((current) => (current === pageId ? null : current));
    }
  };

  const handleRetryBubbleAudio = async (speechBubbleId: string) => {
    setActionError(null);
    setRetryingBubbleId(speechBubbleId);
    try {
      await retryBubbleAudioMutation.mutate({ speechBubbleId });
    } catch (error) {
      setActionError(getErrorMessage(error, "Failed to retry bubble audio generation."));
    } finally {
      setRetryingBubbleId((current) => (current === speechBubbleId ? null : current));
    }
  };

  const handleOpenSpeedSheet = (opener?: HTMLElement | null) => {
    setSpeedSheetOpener(opener ?? null);
    setIsSpeedSheetOpen(true);
  };

  return (
    <section class="flex flex-col gap-5">
      {/* Hidden audio element managed by ReaderScreen */}
      <audio
        ref={(el) => setAudioElement(el)}
        preload="auto"
        onTimeUpdate={(event) => {
          setCurrentTimeMs(Math.round(event.currentTarget.currentTime * 1000));
        }}
        onEnded={handleAudioEnded}
        onError={() => {
          setIsPlaying(false);
        }}
      />

      {/* Top navigation & chapter header */}
      <div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div class="space-y-2">
          <div class="flex flex-wrap items-center gap-3 text-xs font-medium text-foreground-muted">
            <a
              href="/dashboard"
              class="inline-flex items-center gap-1.5 transition-colors hover:text-foreground"
            >
              <span aria-hidden="true">←</span>
              <span>Back to Library</span>
            </a>

            <Loading>
              <Show when={manifest()}>
                {(data) => (
                  <>
                    <span aria-hidden="true" class="text-border-strong">
                      /
                    </span>
                    <a
                      href={`/volumes/${data().volume.id}/voices`}
                      class="transition-colors hover:text-foreground"
                    >
                      Voice Casting
                    </a>
                  </>
                )}
              </Show>
            </Loading>
          </div>

          <div class="flex flex-wrap items-center gap-3">
            <h1 class="font-display text-2xl font-bold tracking-tight text-foreground">
              <Loading fallback="Synced Manga Reader">
                <Show when={manifest()} fallback="Synced Manga Reader">
                  {(data) => (
                    <>
                      {data().volume.title} · Ch. {data().chapter.chapterNumber}:{" "}
                      {data().chapter.title}
                    </>
                  )}
                </Show>
              </Loading>
            </h1>

            <Loading>
              <Show when={isPolling()}>
                <span
                  role="status"
                  class="inline-flex items-center gap-1.5 rounded-full border border-bubble/35 bg-bubble/10 px-2.5 py-0.5 text-xs font-medium text-bubble"
                >
                  <span aria-hidden="true" class="size-1.5 animate-pulse rounded-full bg-bubble" />
                  <span>Syncing updates</span>
                </span>
              </Show>
            </Loading>
          </div>
        </div>

        <div class="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            aria-expanded={isScriptOpen() ? "true" : "false"}
            onClick={() => setIsScriptOpen((open) => !open)}
          >
            {isScriptOpen() ? "Hide Script" : "Show Script"}
          </Button>
        </div>
      </div>

      <Show when={actionError()}>
        {(message) => (
          <div
            role="alert"
            class="flex items-center justify-between gap-3 rounded-control border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
          >
            <span>{message()}</span>
            <Button variant="ghost" size="sm" onClick={() => setActionError(null)}>
              Dismiss
            </Button>
          </div>
        )}
      </Show>

      <Loading
        fallback={
          <div aria-label="Loading synced reader" class="flex flex-col gap-4">
            <div class="h-120 animate-pulse rounded-overlay border border-border bg-surface" />
            <div class="h-32 animate-pulse rounded-overlay border border-border bg-surface" />
          </div>
        }
      >
        <Switch>
          <Match when={manifestQuery.isPending}>
            <div aria-label="Loading synced reader" class="flex flex-col gap-4">
              <div class="h-120 animate-pulse rounded-overlay border border-border bg-surface" />
              <div class="h-32 animate-pulse rounded-overlay border border-border bg-surface" />
            </div>
          </Match>

          <Match when={manifestQuery.isError}>
            <div
              role="alert"
              class="flex flex-col items-start gap-3 rounded-overlay border border-danger/40 bg-surface p-6 shadow-panel"
            >
              <div>
                <h2 class="font-display text-base font-semibold text-foreground">
                  Could not load chapter
                </h2>
                <p class="mt-1 text-sm text-foreground-muted">
                  {getErrorMessage(
                    manifestQuery.error,
                    "This chapter could not be found or you do not have access to it.",
                  )}
                </p>
              </div>
              <div class="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => manifestQuery.refetch()}>
                  Try again
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  render={(buttonProps) => <a {...buttonProps} href="/dashboard" />}
                >
                  Back to Library
                </Button>
              </div>
            </div>
          </Match>

          <Match when={manifest()}>
            {(data) => (
              <div class="flex flex-col gap-4">
                <div class="grid grid-cols-1 gap-4 lg:grid-cols-12">
                  {/* Main manga page & SVG bubble highlight canvas */}
                  <div class={isScriptOpen() ? "lg:col-span-8" : "lg:col-span-12"}>
                    <PageCanvas
                      page={currentPage()}
                      activePanelId={activePanelId()}
                      activeBubbleId={activeBubbleId()}
                      isPlaying={isPlaying()}
                      retryingPageId={retryingPageId()}
                      onSelectBubble={handleSelectBubble}
                      onRetryPageParse={handleRetryPageParse}
                      viewportOverlay={
                        <ReaderMenu
                          currentPageNumber={currentPage()?.pageNumber ?? 0}
                          totalPages={data().pages.length}
                          currentBubblePosition={(activeQueueItem()?.index ?? -1) + 1}
                          totalBubbles={queue().length}
                          isScriptOpen={isScriptOpen()}
                          readingDirection={readingDirection()}
                          isUpdatingDirection={updateDirectionMutation.isPending}
                          playbackSpeed={playbackSpeed()}
                          autoAdvance={autoAdvance()}
                          volumeId={data().volume.id}
                          onToggleScript={() => setIsScriptOpen((open) => !open)}
                          onToggleReadingDirection={handleToggleReadingDirection}
                          onOpenSpeedSheet={handleOpenSpeedSheet}
                          onToggleAutoAdvance={() => setAutoAdvance((enabled) => !enabled)}
                        />
                      }
                    />
                  </div>

                  {/* Collapsible current-page script & retry panel */}
                  <Show when={isScriptOpen()}>
                    <aside
                      aria-label="Page dialogue script"
                      class="flex flex-col rounded-overlay border border-border bg-surface p-4 shadow-panel lg:col-span-4"
                    >
                      <div class="flex items-center justify-between gap-2">
                        <div>
                          <h2 class="font-display text-sm font-semibold text-foreground">
                            Page {currentPage()?.pageNumber ?? 0} Script
                          </h2>
                          <p class="text-xs text-foreground-subtle">
                            Click any line to jump straight to that bubble.
                          </p>
                        </div>
                        <span class="rounded-panel bg-surface-elevated px-2 py-0.5 font-mono text-[11px] text-foreground-muted">
                          {currentPageBubbles().length} lines
                        </span>
                      </div>

                      <Separator decorative class="my-3" />

                      <Show
                        when={currentPageBubbles().length > 0}
                        fallback={
                          <p class="py-8 text-center text-xs text-foreground-subtle">
                            No speech bubbles detected on this page.
                          </p>
                        }
                      >
                        <ol class="flex max-h-136 flex-col gap-2 overflow-y-auto pr-1">
                          <For each={currentPageBubbles()}>
                            {(bubble) => {
                              const isActive = () => activeBubbleId() === bubble.id;
                              const badge = () =>
                                getEmotionBadgeMeta(bubble.emotion, bubble.isNarration);
                              const isRetryingAudio = () => retryingBubbleId() === bubble.id;

                              return (
                                <li
                                  class={`flex flex-col gap-2 rounded-control border p-3 transition-colors ${
                                    isActive()
                                      ? "border-bubble bg-bubble/10"
                                      : "border-border/80 bg-surface-elevated/50 hover:border-border-strong"
                                  }`}
                                >
                                  <button
                                    type="button"
                                    class="flex w-full cursor-pointer flex-col gap-1.5 text-left outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                                    onClick={() => handleSelectBubble(bubble.id)}
                                  >
                                    <div class="flex flex-wrap items-center justify-between gap-1.5">
                                      <span class="text-xs font-semibold text-foreground">
                                        {bubble.isNarration
                                          ? "Narrator"
                                          : (bubble.speakerName ?? "Unknown Speaker")}
                                      </span>
                                      <span
                                        class={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${badge().badgeClass}`}
                                      >
                                        {badge().label}
                                      </span>
                                    </div>
                                    <p class="text-xs leading-relaxed text-foreground-muted">
                                      {bubble.text}
                                    </p>
                                  </button>

                                  <Show when={bubble.audio.status === "failed"}>
                                    <div class="flex items-center justify-between gap-2 border-t border-border/60 pt-2">
                                      <span class="truncate text-[11px] text-danger">
                                        {bubble.audio.errorMessage ?? "Audio synthesis failed"}
                                      </span>
                                      <Button
                                        variant="danger"
                                        size="sm"
                                        aria-label={`Retry Audio for bubble ${bubble.id}`}
                                        disabled={isRetryingAudio()}
                                        onClick={() => handleRetryBubbleAudio(bubble.id)}
                                      >
                                        {isRetryingAudio() ? "Retrying..." : "Retry Audio"}
                                      </Button>
                                    </div>
                                  </Show>
                                </li>
                              );
                            }}
                          </For>
                        </ol>
                      </Show>
                    </aside>
                  </Show>
                </div>

                {/* Bottom transport bar & active caption strip */}
                <PlaybackControls
                  isPlaying={isPlaying()}
                  canPlay={canPlay()}
                  hasPrevBubble={hasPrevBubble()}
                  hasNextBubble={hasNextBubble()}
                  hasPrevPage={hasPrevPage()}
                  hasNextPage={hasNextPage()}
                  currentPageNumber={currentPage()?.pageNumber ?? 0}
                  totalPages={data().pages.length}
                  currentBubblePosition={(activeQueueItem()?.index ?? -1) + 1}
                  totalBubbles={queue().length}
                  playbackSpeed={playbackSpeed()}
                  isSpeedSheetOpen={isSpeedSheetOpen()}
                  autoAdvance={autoAdvance()}
                  readingDirection={readingDirection()}
                  isUpdatingDirection={updateDirectionMutation.isPending}
                  activeBubble={activeBubble()}
                  wordTimings={wordTimings()}
                  activeWordIndex={activeWordIndex()}
                  onTogglePlay={handleTogglePlay}
                  onPrevBubble={() => handleStepBubble(-1)}
                  onNextBubble={() => handleStepBubble(1)}
                  onPrevPage={() => handleSelectPage(activePageIndex() - 1)}
                  onNextPage={() => handleSelectPage(activePageIndex() + 1)}
                  onOpenSpeedSheet={handleOpenSpeedSheet}
                  onToggleAutoAdvance={() => setAutoAdvance((enabled) => !enabled)}
                  onToggleReadingDirection={handleToggleReadingDirection}
                />

                {/* Spotify-inspired playback speed bottom sheet */}
                <SpeedSheet
                  open={isSpeedSheetOpen()}
                  speed={playbackSpeed()}
                  openerRef={() => speedSheetOpener()}
                  onCommit={(speed) => setPlaybackSpeed(speed)}
                  onClose={() => setIsSpeedSheetOpen(false)}
                />
              </div>
            )}
          </Match>
        </Switch>
      </Loading>
    </section>
  );
}
