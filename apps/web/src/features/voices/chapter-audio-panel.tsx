import { For, Show } from "solid-js";

import { Button, Separator } from "~/components/ui";
import { formatPageCount, getChapterStatusMeta } from "~/features/library/library.helpers";

import {
  canStartChapterAudio,
  getChapterAudioStatusMeta,
  isActiveAudioStatus,
  type VolumeChapter,
} from "./voices.helpers";

export interface ChapterAudioPanelProps {
  chapters: readonly VolumeChapter[];
  startingChapterId: string | null;
  onStartChapterAudio: (chapterId: string) => void;
}

function getActionLabel(chapter: VolumeChapter, isStarting: boolean): string {
  if (isStarting) {
    return "Starting...";
  }
  if (chapter.audioStatus === "queued") {
    return "Queued...";
  }
  if (chapter.audioStatus === "generating") {
    return "Generating...";
  }
  if (chapter.audioStatus === "failed") {
    return "Retry Audio";
  }
  if (chapter.audioStatus === "ready") {
    return "Regenerate Audio";
  }
  return "Generate Audio";
}

export function ChapterAudioPanel(props: ChapterAudioPanelProps) {
  return (
    <section
      aria-label="Chapter audio generation"
      class="flex flex-col rounded-overlay border border-border bg-surface p-5 shadow-panel"
    >
      <div>
        <h2 class="font-display text-lg font-semibold tracking-tight text-foreground">
          Chapter Audio Generation
        </h2>
        <p class="mt-0.5 text-xs text-foreground-muted">
          Generate expressive ElevenLabs dialogue audio with bubble timestamps for parsed chapters.
        </p>
      </div>

      <Separator decorative class="my-4" />

      <Show
        when={props.chapters.length > 0}
        fallback={
          <div class="rounded-control border border-dashed border-border px-4 py-8 text-center text-sm text-foreground-subtle">
            No chapters in this volume yet.
          </div>
        }
      >
        <ul class="flex flex-col gap-2.5" aria-label="Volume chapters">
          <For each={props.chapters}>
            {(chapter) => {
              const visionMeta = () => getChapterStatusMeta(chapter.status);
              const audioMeta = () => getChapterAudioStatusMeta(chapter.audioStatus);
              const isStarting = () => props.startingChapterId === chapter.id;
              const isParsed = () => chapter.status === "parsed";
              const isAudioActive = () => isActiveAudioStatus(chapter.audioStatus);
              const canTrigger = () => canStartChapterAudio(chapter) && !isStarting();

              return (
                <li class="flex flex-col gap-3 rounded-control border border-border/80 bg-surface-elevated/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div class="min-w-0 flex-1 space-y-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="rounded-panel bg-ink-950 px-2 py-0.5 font-mono text-xs font-medium text-foreground-muted">
                        Ch. {chapter.chapterNumber}
                      </span>
                      <span class="truncate text-sm font-medium text-foreground">
                        {chapter.title}
                      </span>
                      <span class="text-xs text-foreground-subtle">
                        {formatPageCount(chapter.pageCount)}
                      </span>
                    </div>

                    <Show when={chapter.audioStatus === "failed" && chapter.audioErrorMessage}>
                      {(errorMessage) => (
                        <p
                          role="alert"
                          title={errorMessage()}
                          class="text-xs text-danger"
                          data-testid={`chapter-audio-error-${chapter.id}`}
                        >
                          {errorMessage()}
                        </p>
                      )}
                    </Show>
                  </div>

                  <div class="flex flex-wrap items-center gap-2 sm:shrink-0">
                    <span
                      class={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${visionMeta().badgeClass}`}
                      data-vision-status={chapter.status}
                    >
                      <span
                        aria-hidden="true"
                        class={`size-1.5 rounded-full ${visionMeta().dotClass} ${visionMeta().pulse ? "animate-pulse" : ""}`}
                      />
                      <span>{visionMeta().label}</span>
                    </span>

                    <span
                      class={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${audioMeta().badgeClass}`}
                      data-audio-status={chapter.audioStatus}
                    >
                      <span
                        aria-hidden="true"
                        class={`size-1.5 rounded-full ${audioMeta().dotClass} ${audioMeta().pulse ? "animate-pulse" : ""}`}
                      />
                      <span>{audioMeta().label}</span>
                    </span>

                    <Show
                      when={isParsed()}
                      fallback={
                        <span class="text-xs text-foreground-subtle">Parse chapter first</span>
                      }
                    >
                      <Button
                        variant={
                          chapter.audioStatus === "idle"
                            ? "primary"
                            : chapter.audioStatus === "failed"
                              ? "secondary"
                              : "ghost"
                        }
                        size="sm"
                        disabled={!canTrigger() || isAudioActive()}
                        aria-label={`${getActionLabel(chapter, isStarting())} for chapter ${chapter.chapterNumber}`}
                        onClick={() => props.onStartChapterAudio(chapter.id)}
                      >
                        {getActionLabel(chapter, isStarting())}
                      </Button>

                      <Button
                        variant={chapter.audioStatus === "ready" ? "primary" : "secondary"}
                        size="sm"
                        data-audio-ready={chapter.audioStatus === "ready" ? "true" : undefined}
                        render={(buttonProps) => (
                          <a {...buttonProps} href={`/reader/${encodeURIComponent(chapter.id)}`} />
                        )}
                      >
                        Open Reader
                      </Button>
                    </Show>
                  </div>
                </li>
              );
            }}
          </For>
        </ul>
      </Show>
    </section>
  );
}
