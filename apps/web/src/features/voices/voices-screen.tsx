import { createMemo, createSignal, Loading, Match, Show, Switch } from "solid-js";

import { Button } from "~/components/ui";
import { getReadingDirectionMeta } from "~/features/library/library.helpers";

import { ChapterAudioPanel } from "./chapter-audio-panel";
import { CharacterRosterPanel } from "./character-roster-panel";
import { QuotaMeterCard } from "./quota-meter-card";
import { hasActiveAudioChapters } from "./voices.helpers";
import {
  useAssignCharacterVoiceMutation,
  useAutoCastMutation,
  useMyQuotaQuery,
  useStartChapterAudioMutation,
  useVoiceCatalogQuery,
  useVolumeCharactersQuery,
  useVolumeDetailQuery,
} from "./voices.queries";

export interface VoicesScreenProps {
  volumeId: string;
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return fallback;
}

export function VoicesScreen(props: VoicesScreenProps) {
  const volumeId = () => props.volumeId;

  const volumeQuery = useVolumeDetailQuery(volumeId);
  const catalogQuery = useVoiceCatalogQuery();
  const charactersQuery = useVolumeCharactersQuery(volumeId);
  const quotaQuery = useMyQuotaQuery();

  const autoCastMutation = useAutoCastMutation(volumeId);
  const assignVoiceMutation = useAssignCharacterVoiceMutation(volumeId);
  const startAudioMutation = useStartChapterAudioMutation(volumeId);

  const [actionError, setActionError] = createSignal<string | null>(null);
  const [statusNotice, setStatusNotice] = createSignal<string | null>(null);
  const [assigningCharacterId, setAssigningCharacterId] = createSignal<string | null>(null);
  const [startingChapterId, setStartingChapterId] = createSignal<string | null>(null);

  const isPolling = createMemo(() => hasActiveAudioChapters(volumeQuery.data?.chapters));

  const handleAutoCast = async (overwrite: boolean) => {
    setActionError(null);
    setStatusNotice(null);
    try {
      const result = await autoCastMutation.mutate({
        volumeId: volumeId(),
        overwrite,
      });
      if (result.updatedCount === 0) {
        setStatusNotice("All characters already have assigned voices.");
      } else {
        setStatusNotice(
          result.updatedCount === 1
            ? "Assigned a voice to 1 character."
            : `Assigned voices to ${result.updatedCount} characters.`,
        );
      }
    } catch (error) {
      setActionError(getErrorMessage(error, "Failed to auto-cast voices."));
    }
  };

  const handleAssignVoice = async (characterId: string, voiceId: string | null) => {
    setActionError(null);
    setStatusNotice(null);
    setAssigningCharacterId(characterId);
    try {
      await assignVoiceMutation.mutate({ characterId, voiceId });
    } catch (error) {
      setActionError(getErrorMessage(error, "Failed to assign voice."));
    } finally {
      setAssigningCharacterId((current) => (current === characterId ? null : current));
    }
  };

  const handleStartChapterAudio = async (chapterId: string) => {
    setActionError(null);
    setStatusNotice(null);
    setStartingChapterId(chapterId);
    try {
      await startAudioMutation.mutate({ chapterId });
    } catch (error) {
      setActionError(getErrorMessage(error, "Failed to start chapter audio generation."));
    } finally {
      setStartingChapterId((current) => (current === chapterId ? null : current));
    }
  };

  return (
    <section class="flex flex-col gap-6">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div class="space-y-2">
          <a
            href="/dashboard"
            class="inline-flex items-center gap-1.5 text-xs font-medium text-foreground-muted transition-colors hover:text-foreground"
          >
            <span aria-hidden="true">←</span>
            <span>Back to Library</span>
          </a>

          <div class="flex flex-wrap items-center gap-3">
            <h1 class="font-display text-2xl font-bold tracking-tight text-foreground">
              <Loading fallback="Voice Casting & Audio">
                {volumeQuery.data?.title ?? "Voice Casting & Audio"}
              </Loading>
            </h1>

            <Loading>
              <Show when={volumeQuery.data}>
                {(volume) => {
                  const direction = () => getReadingDirectionMeta(volume().readingDirection);
                  return (
                    <span
                      title={direction().fullLabel}
                      class="rounded-panel border border-border bg-surface-elevated px-2 py-0.5 font-mono text-[11px] font-semibold tracking-wider text-foreground"
                    >
                      {direction().shortLabel}
                    </span>
                  );
                }}
              </Show>

              <Show when={isPolling()}>
                <span
                  role="status"
                  class="inline-flex items-center gap-1.5 rounded-full border border-bubble/35 bg-bubble/10 px-2.5 py-0.5 text-xs font-medium text-bubble"
                >
                  <span aria-hidden="true" class="size-1.5 animate-pulse rounded-full bg-bubble" />
                  <span>Live audio status updating</span>
                </span>
              </Show>
            </Loading>
          </div>

          <p class="text-sm text-foreground-muted">
            Cast ElevenLabs voices for extracted speakers and generate synced chapter audio.
          </p>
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

      <Show when={statusNotice()}>
        {(message) => (
          <div
            role="status"
            class="flex items-center justify-between gap-3 rounded-control border border-success/35 bg-success/10 px-4 py-3 text-sm text-success"
          >
            <span>{message()}</span>
            <Button variant="ghost" size="sm" onClick={() => setStatusNotice(null)}>
              Dismiss
            </Button>
          </div>
        )}
      </Show>

      <Loading
        fallback={
          <div aria-label="Loading voice casting workspace" class="flex flex-col gap-5">
            <div class="h-24 animate-pulse rounded-overlay border border-border bg-surface" />
            <div class="h-64 animate-pulse rounded-overlay border border-border bg-surface" />
            <div class="h-56 animate-pulse rounded-overlay border border-border bg-surface" />
          </div>
        }
      >
        <Switch>
          <Match when={volumeQuery.isPending}>
            <div aria-label="Loading voice casting workspace" class="flex flex-col gap-5">
              <div class="h-24 animate-pulse rounded-overlay border border-border bg-surface" />
              <div class="h-64 animate-pulse rounded-overlay border border-border bg-surface" />
              <div class="h-56 animate-pulse rounded-overlay border border-border bg-surface" />
            </div>
          </Match>

          <Match when={volumeQuery.isError}>
            <div
              role="alert"
              class="flex flex-col items-start gap-3 rounded-overlay border border-danger/40 bg-surface p-6 shadow-panel"
            >
              <div>
                <h2 class="font-display text-base font-semibold text-foreground">
                  Could not load volume
                </h2>
                <p class="mt-1 text-sm text-foreground-muted">
                  {getErrorMessage(volumeQuery.error, "This volume could not be found.")}
                </p>
              </div>
              <div class="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => volumeQuery.refetch()}>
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

          <Match when={volumeQuery.data}>
            {(volume) => (
              <div class="flex flex-col gap-5">
                <QuotaMeterCard
                  quota={quotaQuery.data}
                  isPending={quotaQuery.isPending}
                  isError={quotaQuery.isError}
                />

                <CharacterRosterPanel
                  characters={charactersQuery.data?.characters ?? []}
                  voices={catalogQuery.data ?? []}
                  narratorVoiceId={charactersQuery.data?.narratorVoiceId ?? null}
                  isAutoCasting={autoCastMutation.isPending}
                  assigningCharacterId={assigningCharacterId()}
                  onAutoCast={handleAutoCast}
                  onAssignVoice={handleAssignVoice}
                />

                <ChapterAudioPanel
                  chapters={volume().chapters}
                  startingChapterId={startingChapterId()}
                  onStartChapterAudio={handleStartChapterAudio}
                />
              </div>
            )}
          </Match>
        </Switch>
      </Loading>
    </section>
  );
}
