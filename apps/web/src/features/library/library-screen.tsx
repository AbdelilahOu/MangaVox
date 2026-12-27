import { createMemo, createSignal, For, Loading, Match, Show, Switch } from "solid-js";

import { Button } from "~/components/ui";

import { DeleteConfirmDialog, type DeleteTarget } from "./delete-confirm-dialog";
import {
  hasActiveProcessingChapters,
  type LibraryChapter,
  type LibraryVolume,
} from "./library.helpers";
import {
  useDeleteChapterMutation,
  useDeleteVolumeMutation,
  useLibraryVolumesQuery,
  useRetryChapterParseMutation,
} from "./library.queries";
import { VolumeCard } from "./volume-card";

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return fallback;
}

export function LibraryScreen() {
  const volumesQuery = useLibraryVolumesQuery();
  const deleteVolumeMutation = useDeleteVolumeMutation();
  const deleteChapterMutation = useDeleteChapterMutation();
  const retryChapterParseMutation = useRetryChapterParseMutation();

  const [deleteTarget, setDeleteTarget] = createSignal<DeleteTarget | null>(null);
  const [deleteError, setDeleteError] = createSignal<string | null>(null);
  const [actionError, setActionError] = createSignal<string | null>(null);
  const [retryingChapterId, setRetryingChapterId] = createSignal<string | null>(null);

  const volumes = createMemo(() => volumesQuery.data ?? []);
  const isPolling = createMemo(() => hasActiveProcessingChapters(volumesQuery.data));
  const isDeleting = () => deleteVolumeMutation.isPending || deleteChapterMutation.isPending;

  const handleRequestDeleteVolume = (volume: LibraryVolume) => {
    setDeleteError(null);
    setDeleteTarget({
      kind: "volume",
      volumeId: volume.id,
      title: volume.title,
      chapterCount: volume.chapterCount,
    });
  };

  const handleRequestDeleteChapter = (volume: LibraryVolume, chapter: LibraryChapter) => {
    setDeleteError(null);
    setDeleteTarget({
      kind: "chapter",
      chapterId: chapter.id,
      volumeTitle: volume.title,
      chapterNumber: chapter.chapterNumber,
      chapterTitle: chapter.title,
    });
  };

  const handleConfirmDelete = async (target: DeleteTarget) => {
    setDeleteError(null);
    try {
      if (target.kind === "volume") {
        await deleteVolumeMutation.mutate({ volumeId: target.volumeId });
      } else {
        await deleteChapterMutation.mutate({ chapterId: target.chapterId });
      }
      setDeleteTarget(null);
    } catch (error) {
      setDeleteError(getErrorMessage(error, "Failed to delete item. Please try again."));
    }
  };

  const handleRetryChapterParse = async (chapterId: string) => {
    setActionError(null);
    setRetryingChapterId(chapterId);
    try {
      await retryChapterParseMutation.mutate({ chapterId });
    } catch (error) {
      setActionError(getErrorMessage(error, "Failed to retry chapter parse."));
    } finally {
      setRetryingChapterId((current) => (current === chapterId ? null : current));
    }
  };

  return (
    <section class="flex flex-col gap-6">
      <header class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div class="flex flex-wrap items-center gap-3">
            <h1 class="font-display text-2xl font-bold tracking-tight text-foreground">Library</h1>
            <Loading>
              <Show when={isPolling()}>
                <span
                  role="status"
                  class="inline-flex items-center gap-1.5 rounded-full border border-bubble/35 bg-bubble/10 px-2.5 py-0.5 text-xs font-medium text-bubble"
                >
                  <span aria-hidden="true" class="size-1.5 animate-pulse rounded-full bg-bubble" />
                  <span>Live status updating</span>
                </span>
              </Show>
            </Loading>
          </div>
          <p class="mt-1 text-sm text-foreground-muted">
            Your private manga volumes, chapters, and live vision parsing status.
          </p>
        </div>

        <Button
          variant="primary"
          size="md"
          render={(buttonProps) => <a {...buttonProps} href="/upload" />}
        >
          Upload Manga
        </Button>
      </header>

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
          <div aria-label="Loading library" class="grid grid-cols-1 gap-4">
            <div class="h-44 animate-pulse rounded-overlay border border-border bg-surface" />
            <div class="h-44 animate-pulse rounded-overlay border border-border bg-surface" />
          </div>
        }
      >
        <Switch>
          <Match when={volumesQuery.isPending}>
            <div aria-label="Loading library" class="grid grid-cols-1 gap-4">
              <div class="h-44 animate-pulse rounded-overlay border border-border bg-surface" />
              <div class="h-44 animate-pulse rounded-overlay border border-border bg-surface" />
            </div>
          </Match>

          <Match when={volumesQuery.isError}>
            <div
              role="alert"
              class="flex flex-col items-start gap-3 rounded-overlay border border-danger/40 bg-surface p-6 shadow-panel"
            >
              <div>
                <h2 class="font-display text-base font-semibold text-foreground">
                  Could not load your library
                </h2>
                <p class="mt-1 text-sm text-foreground-muted">
                  {getErrorMessage(volumesQuery.error, "An unexpected error occurred.")}
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => volumesQuery.refetch()}>
                Try again
              </Button>
            </div>
          </Match>

          <Match when={volumes().length === 0}>
            <div class="flex flex-col items-center justify-center rounded-overlay border border-dashed border-border-strong bg-surface px-6 py-16 text-center shadow-panel">
              <div
                aria-hidden="true"
                class="mb-4 flex size-12 items-center justify-center rounded-panel border border-border bg-surface-elevated font-mono text-xs font-semibold text-accent"
              >
                RTL
              </div>
              <h2 class="font-display text-xl font-semibold tracking-tight text-foreground">
                Your private library is empty
              </h2>
              <p class="mt-2 max-w-md text-sm text-foreground-muted">
                Drop a manga PDF or page images to split pages in your browser, extract ordered
                panels and speech bubbles, and prepare chapters for audio playback.
              </p>
              <div class="mt-6">
                <Button
                  variant="primary"
                  size="md"
                  render={(buttonProps) => <a {...buttonProps} href="/upload" />}
                >
                  Upload your first manga
                </Button>
              </div>
            </div>
          </Match>

          <Match when={volumes().length > 0}>
            <div class="grid grid-cols-1 gap-5">
              <For each={volumes()}>
                {(volume) => (
                  <VolumeCard
                    volume={volume}
                    retryingChapterId={retryingChapterId()}
                    onRetryChapterParse={handleRetryChapterParse}
                    onRequestDeleteVolume={handleRequestDeleteVolume}
                    onRequestDeleteChapter={handleRequestDeleteChapter}
                  />
                )}
              </For>
            </div>
          </Match>
        </Switch>
      </Loading>

      <DeleteConfirmDialog
        target={deleteTarget()}
        isPending={isDeleting()}
        errorMessage={deleteError()}
        onClose={() => {
          setDeleteError(null);
          setDeleteTarget(null);
        }}
        onConfirm={handleConfirmDelete}
      />
    </section>
  );
}
