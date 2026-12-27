import { createSignal, For, Show } from "solid-js";

import { Button, Separator } from "~/components/ui";

import { ChapterRow } from "./chapter-row";
import {
  buildCoverMediaUrl,
  formatChapterCount,
  getReadingDirectionMeta,
  isActiveChapterStatus,
  type LibraryChapter,
  type LibraryVolume,
} from "./library.helpers";

export interface VolumeCardProps {
  volume: LibraryVolume;
  retryingChapterId: string | null;
  onRetryChapterParse: (chapterId: string) => void;
  onRequestDeleteVolume: (volume: LibraryVolume) => void;
  onRequestDeleteChapter: (volume: LibraryVolume, chapter: LibraryChapter) => void;
}

export function VolumeCard(props: VolumeCardProps) {
  const [coverFailed, setCoverFailed] = createSignal(false);

  const coverUrl = () => {
    if (coverFailed()) {
      return null;
    }
    return buildCoverMediaUrl(props.volume.coverPageId);
  };

  const readingDirection = () => getReadingDirectionMeta(props.volume.readingDirection);
  const hasActiveChapters = () =>
    props.volume.chapters.some((chapter) => isActiveChapterStatus(chapter.status));

  return (
    <article class="flex flex-col rounded-overlay border border-border bg-surface p-5 shadow-panel">
      <div class="flex flex-col gap-4 sm:flex-row sm:items-start">
        <div class="relative aspect-[3/4] w-24 shrink-0 overflow-hidden rounded-panel border border-border bg-ink-950">
          <Show
            when={coverUrl()}
            fallback={
              <div
                aria-label={`${props.volume.title} cover placeholder`}
                class="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-b from-surface-elevated to-ink-950 p-2 text-center"
              >
                <span class="h-6 w-6 rounded-panel border border-border-strong bg-surface/80" />
                <span class="font-mono text-[10px] uppercase tracking-wider text-foreground-subtle">
                  No cover
                </span>
              </div>
            }
          >
            {(url) => (
              <img
                src={url()}
                alt={`${props.volume.title} cover`}
                loading="lazy"
                class="h-full w-full object-cover"
                onError={() => setCoverFailed(true)}
              />
            )}
          </Show>
        </div>

        <div class="flex min-w-0 flex-1 flex-col gap-2">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0 space-y-1.5">
              <h2 class="truncate font-display text-lg font-semibold tracking-tight text-foreground">
                {props.volume.title}
              </h2>

              <div class="flex flex-wrap items-center gap-2 text-xs text-foreground-muted">
                <span
                  title={readingDirection().fullLabel}
                  class="rounded-panel border border-border bg-surface-elevated px-2 py-0.5 font-mono text-[11px] font-semibold tracking-wider text-foreground"
                >
                  {readingDirection().shortLabel}
                </span>
                <span>{formatChapterCount(props.volume.chapterCount)}</span>
                <Show when={hasActiveChapters()}>
                  <span class="inline-flex items-center gap-1.5 text-bubble">
                    <span
                      aria-hidden="true"
                      class="size-1.5 animate-pulse rounded-full bg-bubble"
                    />
                    <span>Processing</span>
                  </span>
                </Show>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                render={(buttonProps) => (
                  <a
                    {...buttonProps}
                    href={`/volumes/${encodeURIComponent(props.volume.id)}/voices`}
                  />
                )}
              >
                Cast Voices & Audio
              </Button>
              <Button
                variant="ghost"
                size="sm"
                class="text-foreground-subtle hover:text-danger"
                aria-label={`Delete volume ${props.volume.title}`}
                onClick={() => props.onRequestDeleteVolume(props.volume)}
              >
                Delete volume
              </Button>
            </div>
          </div>
        </div>
      </div>

      <Separator decorative class="my-4" />

      <Show
        when={props.volume.chapters.length > 0}
        fallback={
          <div class="flex items-center justify-between gap-3 rounded-control border border-dashed border-border px-3.5 py-3 text-xs text-foreground-subtle">
            <span>No chapters uploaded in this volume yet.</span>
            <a
              href="/upload"
              class="font-medium text-accent transition-colors hover:text-accent-hover"
            >
              Upload chapter
            </a>
          </div>
        }
      >
        <ul class="flex flex-col gap-2" aria-label={`Chapters in ${props.volume.title}`}>
          <For each={props.volume.chapters}>
            {(chapter) => (
              <ChapterRow
                chapter={chapter}
                volumeTitle={props.volume.title}
                isRetrying={props.retryingChapterId === chapter.id}
                onRetryParse={props.onRetryChapterParse}
                onRequestDelete={(targetChapter) =>
                  props.onRequestDeleteChapter(props.volume, targetChapter)
                }
              />
            )}
          </For>
        </ul>
      </Show>
    </article>
  );
}
