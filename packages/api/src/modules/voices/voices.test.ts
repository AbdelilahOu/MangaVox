import { createRouterClient } from "@orpc/server";
import { describe, expect, it } from "vite-plus/test";

import type { Context } from "../../context";
import { createTestDb, createTestSession } from "../../test-helpers";
import {
  DEFAULT_CURATED_VOICES,
  getDefaultNarratorVoiceId,
  type VoiceCatalogPort,
} from "./voices.ports";
import { createVoicesRouter } from "./voices.router";
import type { VoiceProfile } from "./voices.schemas";
import {
  sortCharacterRoster,
  type VoiceCharacterRecord,
  type VoicesRepository,
  type VoiceVolumeRecord,
} from "./voices.service";

type InMemoryVoicesStore = {
  volumes: VoiceVolumeRecord[];
  characters: VoiceCharacterRecord[];
  bubbleCounts: Record<string, number>;
};

function createInMemoryVoicesRepository(initial?: Partial<InMemoryVoicesStore>): {
  store: InMemoryVoicesStore;
  repo: VoicesRepository;
} {
  const store: InMemoryVoicesStore = {
    volumes: [...(initial?.volumes ?? [])],
    characters: [...(initial?.characters ?? [])],
    bubbleCounts: { ...initial?.bubbleCounts },
  };

  const repo: VoicesRepository = {
    async findVolume(volumeId, userId) {
      return store.volumes.find((v) => v.id === volumeId && v.userId === userId) ?? null;
    },
    async listVolumeCharactersWithBubbleCounts(volumeId, userId) {
      const items = store.characters
        .filter((c) => c.volumeId === volumeId && c.userId === userId)
        .map((c) => ({
          id: c.id,
          volumeId: c.volumeId,
          name: c.name,
          description: c.description,
          voiceId: c.voiceId,
          bubbleCount: store.bubbleCounts[c.id] ?? 0,
        }));
      return sortCharacterRoster(items);
    },
    async findCharacter(characterId, userId) {
      const found = store.characters.find((c) => c.id === characterId && c.userId === userId);
      return found ? { ...found } : null;
    },
    async updateCharacterVoice(characterId, userId, voiceId) {
      const target = store.characters.find((c) => c.id === characterId && c.userId === userId);
      if (!target) {
        return null;
      }
      target.voiceId = voiceId;
      return { ...target };
    },
  };

  return { store, repo };
}

function seedFixture() {
  return createInMemoryVoicesRepository({
    volumes: [
      { id: "vol-1", userId: "test-user-1", title: "Blade of Dawn" },
      { id: "vol-2", userId: "test-user-2", title: "Other User Volume" },
    ],
    characters: [
      {
        id: "char-1",
        volumeId: "vol-1",
        userId: "test-user-1",
        name: "Akira",
        description: "Protagonist",
        voiceId: null,
      },
      {
        id: "char-2",
        volumeId: "vol-1",
        userId: "test-user-1",
        name: "Sora",
        description: "Rival",
        voiceId: null,
      },
      {
        id: "char-3",
        volumeId: "vol-1",
        userId: "test-user-1",
        name: "Narrator",
        description: null,
        voiceId: null,
      },
      {
        id: "char-4",
        volumeId: "vol-1",
        userId: "test-user-1",
        name: "Kenji",
        description: "Mentor",
        voiceId: null,
      },
    ],
    bubbleCounts: {
      "char-1": 24,
      "char-2": 15,
      "char-3": 8,
      "char-4": 15,
    },
  });
}

function createVoiceClients(repo: VoicesRepository, voiceCatalog?: VoiceCatalogPort) {
  const router = createVoicesRouter({ getRepo: () => repo, voiceCatalog });
  const db = createTestDb();
  const makeClient = (session: Context["session"]) =>
    createRouterClient(router, {
      context: { session, db, voiceCatalog },
    });

  return {
    anonymous: makeClient(null),
    owner: makeClient(createTestSession({ user: { id: "test-user-1" } })),
    otherUser: makeClient(createTestSession({ user: { id: "test-user-2" } })),
  };
}

describe("voices module", () => {
  it("rejects anonymous callers on all voice procedures with UNAUTHORIZED", async () => {
    const { repo } = seedFixture();
    const clients = createVoiceClients(repo);

    await expect(clients.anonymous.listVoices()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(
      clients.anonymous.listVolumeCharacters({ volumeId: "vol-1" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(
      clients.anonymous.assignCharacterVoice({
        characterId: "char-1",
        voiceId: DEFAULT_CURATED_VOICES[1]!.voiceId,
      }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(
      clients.anonymous.autoCastVolumeCharacters({ volumeId: "vol-1", overwrite: false }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("enforces strict cross-tenant ownership isolation with NOT_FOUND", async () => {
    const { repo } = seedFixture();
    const clients = createVoiceClients(repo);

    await expect(
      clients.otherUser.listVolumeCharacters({ volumeId: "vol-1" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    await expect(
      clients.otherUser.assignCharacterVoice({
        characterId: "char-1",
        voiceId: DEFAULT_CURATED_VOICES[1]!.voiceId,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    await expect(
      clients.otherUser.autoCastVolumeCharacters({ volumeId: "vol-1", overwrite: true }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("lists curated voices and volume characters sorted by dialogue bubble count", async () => {
    const { repo } = seedFixture();
    const clients = createVoiceClients(repo);

    const voices = await clients.owner.listVoices();
    expect(voices.length).toBeGreaterThanOrEqual(8);
    expect(voices.some((v) => v.isNarratorDefault)).toBe(true);

    const roster = await clients.owner.listVolumeCharacters({ volumeId: "vol-1" });
    expect(roster.volumeId).toBe("vol-1");
    expect(roster.narratorVoiceId).toBe(getDefaultNarratorVoiceId(voices));
    // Sorted by bubbleCount desc (24, 15, 15, 8), then name asc (Kenji before Sora)
    expect(roster.characters.map((c) => c.name)).toEqual(["Akira", "Kenji", "Sora", "Narrator"]);
    expect(roster.characters.map((c) => c.bubbleCount)).toEqual([24, 15, 15, 8]);
  });

  it("assigns and clears character voices manually and rejects unknown voice IDs", async () => {
    const { repo } = seedFixture();
    const clients = createVoiceClients(repo);

    const rachelVoiceId = DEFAULT_CURATED_VOICES[1]!.voiceId;
    const assigned = await clients.owner.assignCharacterVoice({
      characterId: "char-1",
      voiceId: rachelVoiceId,
    });
    expect(assigned.id).toBe("char-1");
    expect(assigned.voiceId).toBe(rachelVoiceId);

    await expect(
      clients.owner.assignCharacterVoice({
        characterId: "char-1",
        voiceId: "non-existent-voice-id",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

    const cleared = await clients.owner.assignCharacterVoice({
      characterId: "char-1",
      voiceId: null,
    });
    expect(cleared.voiceId).toBeNull();
  });

  it("deterministically auto-casts distinct voices and respects the overwrite flag", async () => {
    const { repo } = seedFixture();
    const clients = createVoiceClients(repo);
    const narratorVoiceId = getDefaultNarratorVoiceId();

    // Manually cast Akira to a specific voice first
    const customVoiceId = DEFAULT_CURATED_VOICES[5]!.voiceId;
    await clients.owner.assignCharacterVoice({
      characterId: "char-1",
      voiceId: customVoiceId,
    });

    // Auto-cast with overwrite: false preserves Akira and casts the remaining 3 characters
    const firstPass = await clients.owner.autoCastVolumeCharacters({
      volumeId: "vol-1",
      overwrite: false,
    });
    expect(firstPass.updatedCount).toBe(3);

    const byName = new Map(firstPass.characters.map((c) => [c.name, c.voiceId]));
    expect(byName.get("Akira")).toBe(customVoiceId);
    expect(byName.get("Narrator")).toBe(narratorVoiceId);
    // All 4 characters have distinct voices
    expect(new Set(firstPass.characters.map((c) => c.voiceId)).size).toBe(4);

    // Running again with overwrite: false is a deterministic no-op
    const secondPass = await clients.owner.autoCastVolumeCharacters({
      volumeId: "vol-1",
      overwrite: false,
    });
    expect(secondPass.updatedCount).toBe(0);
    expect(secondPass.characters).toEqual(firstPass.characters);

    // Running with overwrite: true deterministically reassigns Akira to the first cast pool voice
    const overwritePass = await clients.owner.autoCastVolumeCharacters({
      volumeId: "vol-1",
      overwrite: true,
    });
    const overwriteByName = new Map(overwritePass.characters.map((c) => [c.name, c.voiceId]));
    expect(overwriteByName.get("Akira")).toBe(DEFAULT_CURATED_VOICES[1]!.voiceId);
    expect(overwriteByName.get("Narrator")).toBe(narratorVoiceId);
    expect(new Set(overwritePass.characters.map((c) => c.voiceId)).size).toBe(4);

    // Running overwrite: true again produces identical output with 0 updates
    const repeatOverwrite = await clients.owner.autoCastVolumeCharacters({
      volumeId: "vol-1",
      overwrite: true,
    });
    expect(repeatOverwrite.updatedCount).toBe(0);
    expect(repeatOverwrite.characters).toEqual(overwritePass.characters);
  });

  it("cycles cleanly when a volume has more characters than voices in a custom catalog", async () => {
    const smallCatalog: VoiceCatalogPort = {
      async listVoices(): Promise<VoiceProfile[]> {
        return [
          {
            voiceId: "v-narrator",
            name: "Narrator Voice",
            gender: "neutral",
            tone: "warm",
            description: "Narrator",
            isNarratorDefault: true,
            previewUrl: null,
          },
          {
            voiceId: "v-a",
            name: "Voice A",
            gender: "female",
            tone: "bright",
            description: "Voice A",
            isNarratorDefault: false,
            previewUrl: null,
          },
          {
            voiceId: "v-b",
            name: "Voice B",
            gender: "male",
            tone: "deep",
            description: "Voice B",
            isNarratorDefault: false,
            previewUrl: null,
          },
        ];
      },
    };

    const { repo } = seedFixture();
    const clients = createVoiceClients(repo, smallCatalog);

    const result = await clients.owner.autoCastVolumeCharacters({
      volumeId: "vol-1",
      overwrite: true,
    });
    const byName = new Map(result.characters.map((c) => [c.name, c.voiceId]));
    expect(byName.get("Akira")).toBe("v-a");
    expect(byName.get("Kenji")).toBe("v-b");
    expect(byName.get("Sora")).toBe("v-a");
    expect(byName.get("Narrator")).toBe("v-narrator");
  });
});
