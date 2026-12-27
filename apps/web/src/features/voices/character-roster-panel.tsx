import { createMemo, For, Show } from "solid-js";

import {
  Button,
  Menu,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
  Separator,
} from "~/components/ui";

import {
  formatDialogueCount,
  formatVoiceTone,
  type VoiceProfile,
  type VolumeCharacterRosterItem,
} from "./voices.helpers";

export interface CharacterRosterPanelProps {
  characters: readonly VolumeCharacterRosterItem[];
  voices: readonly VoiceProfile[];
  narratorVoiceId: string | null;
  isAutoCasting: boolean;
  assigningCharacterId: string | null;
  onAutoCast: (overwrite: boolean) => void;
  onAssignVoice: (characterId: string, voiceId: string | null) => void;
}

const CLEAR_VOICE_VALUE = "__clear_voice__";

export function CharacterRosterPanel(props: CharacterRosterPanelProps) {
  const voiceById = createMemo(() => {
    const map = new Map<string, VoiceProfile>();
    for (const voice of props.voices) {
      map.set(voice.voiceId, voice);
    }
    return map;
  });

  const assignedCount = createMemo(
    () => props.characters.filter((item) => item.voiceId !== null).length,
  );

  const narratorVoice = createMemo(() =>
    props.narratorVoiceId ? (voiceById().get(props.narratorVoiceId) ?? null) : null,
  );

  return (
    <section
      aria-label="Character voice roster"
      class="flex flex-col rounded-overlay border border-border bg-surface p-5 shadow-panel"
    >
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 class="font-display text-lg font-semibold tracking-tight text-foreground">
            Character Voices
          </h2>
          <p class="mt-0.5 text-xs text-foreground-muted">
            Assign an ElevenLabs voice to each detected speaker.{" "}
            <Show when={narratorVoice()}>
              {(narrator) => (
                <span class="text-foreground-subtle">
                  Narration defaults to <span class="text-foreground">{narrator().name}</span>.
                </span>
              )}
            </Show>
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <Show when={assignedCount() > 0 && props.characters.length > 0}>
            <Button
              variant="ghost"
              size="sm"
              disabled={props.isAutoCasting || props.voices.length === 0}
              onClick={() => props.onAutoCast(true)}
            >
              Re-cast All
            </Button>
          </Show>
          <Button
            variant="primary"
            size="sm"
            disabled={
              props.isAutoCasting || props.characters.length === 0 || props.voices.length === 0
            }
            onClick={() => props.onAutoCast(false)}
          >
            {props.isAutoCasting ? "Auto-Casting..." : "Auto-Cast Voices"}
          </Button>
        </div>
      </div>

      <Separator decorative class="my-4" />

      <Show
        when={props.characters.length > 0}
        fallback={
          <div class="rounded-control border border-dashed border-border px-4 py-8 text-center text-sm text-foreground-subtle">
            No characters extracted yet. Parse at least one chapter to populate the speaker roster.
          </div>
        }
      >
        <ul class="flex flex-col gap-2.5" aria-label="Detected characters">
          <For each={props.characters}>
            {(character) => {
              const assignedVoice = () =>
                character.voiceId ? (voiceById().get(character.voiceId) ?? null) : null;
              const isAssigning = () => props.assigningCharacterId === character.id;

              return (
                <li class="flex flex-col gap-3 rounded-control border border-border/80 bg-surface-elevated/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div class="min-w-0 flex-1 space-y-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="truncate text-sm font-semibold text-foreground">
                        {character.name}
                      </span>
                      <span class="rounded-panel bg-ink-950 px-2 py-0.5 font-mono text-[11px] text-foreground-muted">
                        {formatDialogueCount(character.bubbleCount)}
                      </span>
                      <Show when={assignedVoice()}>
                        {(voice) => (
                          <span class="rounded-panel border border-border bg-surface px-2 py-0.5 text-[11px] text-foreground-subtle">
                            {voice().gender} · {formatVoiceTone(voice().tone)}
                          </span>
                        )}
                      </Show>
                    </div>

                    <Show when={character.description}>
                      {(description) => (
                        <p class="text-xs text-foreground-subtle">{description()}</p>
                      )}
                    </Show>
                  </div>

                  <div class="flex shrink-0 items-center gap-2">
                    <Menu
                      onAction={(value) => {
                        if (value === CLEAR_VOICE_VALUE) {
                          props.onAssignVoice(character.id, null);
                          return;
                        }
                        if (typeof value === "string" && value.length > 0) {
                          props.onAssignVoice(character.id, value);
                        }
                      }}
                    >
                      <MenuTrigger
                        aria-label={`Assign voice for ${character.name}`}
                        disabled={isAssigning() || props.voices.length === 0}
                        class="min-w-44 justify-between"
                      >
                        <span class="truncate">
                          {isAssigning()
                            ? "Saving..."
                            : (assignedVoice()?.name ?? "Unassigned voice")}
                        </span>
                        <span aria-hidden="true" class="text-xs text-foreground-subtle">
                          ▾
                        </span>
                      </MenuTrigger>

                      <MenuContent align="end" class="max-h-72 w-72 overflow-y-auto">
                        <MenuGroup>
                          <MenuGroupLabel>ElevenLabs Voices</MenuGroupLabel>
                          <For each={props.voices}>
                            {(voice) => {
                              const isSelected = () => character.voiceId === voice.voiceId;
                              return (
                                <MenuItem
                                  value={voice.voiceId}
                                  label={voice.name}
                                  class="flex-col items-start gap-0.5 py-2"
                                >
                                  <div class="flex w-full items-center justify-between gap-2">
                                    <span class="font-medium text-foreground">{voice.name}</span>
                                    <span class="font-mono text-[10px] uppercase tracking-wider text-foreground-subtle">
                                      {isSelected() ? "Selected" : voice.gender}
                                    </span>
                                  </div>
                                  <span class="text-xs text-foreground-subtle">
                                    {formatVoiceTone(voice.tone)}
                                    {voice.isNarratorDefault ? " · Narrator default" : ""}
                                  </span>
                                </MenuItem>
                              );
                            }}
                          </For>
                        </MenuGroup>

                        <Show when={character.voiceId !== null}>
                          <MenuSeparator />
                          <MenuItem
                            value={CLEAR_VOICE_VALUE}
                            class="text-foreground-subtle data-highlighted:text-danger"
                          >
                            Clear voice assignment
                          </MenuItem>
                        </Show>
                      </MenuContent>
                    </Menu>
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
