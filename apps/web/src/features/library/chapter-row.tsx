import { Show } from "solid-js";

import { Button } from "~/components/ui";

import { formatPageCount, getChapterStatusMeta, type LibraryChapter } from "./library.helpers";

export interface ChapterRowProps {
  chapter: LibraryChapter;
  volumeTitle: string;
  isRetrying: boolean;
  onRetryParse: (chapterId: string) => void;
  onRequestDelete: (chapter: LibraryChapter) => void;
}

export function ChapterRow(props: ChapterRowProps) {
  const statusMeta = () => getChapterStatusMeta(props.chapter.status);

  return (
    <li class="flex flex-col gap-3 rounded-control border border-border/80 bg-surface-elevated/60 px-3.5 py-3 transition-colors hover:border-border-strong sm:flex-row sm:items-center sm:justify-between">
      <div class="min-w-0 flex-1 space-y-1">
        <div class="flex flex-wrap items-center gap-2">
          <span class="rounded-panel bg-ink-950 px-2 py-0.5 font-mono text-xs font-medium text-foreground-muted">
            Ch. {props.chapter.chapterNumber}
          </span>
          <span class="truncate text-sm font-medium text-foreground">{props.chapter.title}</span>
          <span class="text-xs text-foreground-subtle">
            {formatPageCount(props.chapter.pageCount)}
          </span>
        </div>

        <Show when={props.chapter.status === "failed" && props.chapter.errorMessage}>
          {(errorMessage) => (
            <p
              title={errorMessage()}
              class="truncate text-xs text-danger"
              data-testid={`chapter-error-${props.chapter.id}`}
            >
              {errorMessage()}
            </p>
          )}
        </Show>
      </div>

      <div class="flex flex-wrap items-center gap-2 sm:shrink-0">
        <span
          class={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusMeta().badgeClass}`}
          data-status={props.chapter.status}
        >
          <span
            aria-hidden="true"
            class={`size-1.5 rounded-full ${statusMeta().dotClass} ${statusMeta().pulse ? "animate-pulse" : ""}`}
          />
          <span>{statusMeta().label}</span>
        </span>

        <Show when={props.chapter.status === "parsed"}>
          <Button
            variant={props.chapter.audioStatus === "ready" ? "primary" : "secondary"}
            size="sm"
            data-audio-ready={props.chapter.audioStatus === "ready" ? "true" : undefined}
            render={(buttonProps) => (
              <a {...buttonProps} href={`/reader/${encodeURIComponent(props.chapter.id)}`} />
            )}
          >
            Read / Listen
          </Button>
        </Show>

        <Show when={props.chapter.status === "failed"}>
          <Button
            variant="secondary"
            size="sm"
            disabled={props.isRetrying}
            onClick={() => props.onRetryParse(props.chapter.id)}
          >
            {props.isRetrying ? "Retrying..." : "Retry parse"}
          </Button>
        </Show>

        <Button
          variant="ghost"
          size="sm"
          class="text-foreground-subtle hover:text-danger"
          aria-label={`Delete chapter ${props.chapter.chapterNumber}: ${props.chapter.title}`}
          onClick={() => props.onRequestDelete(props.chapter)}
        >
          Delete
        </Button>
      </div>
    </li>
  );
}
