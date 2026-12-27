import type { Database } from "@MangaVox/db";
import { character, speechBubble, volume } from "@MangaVox/db/schema/manga";
import { ORPCError } from "@orpc/server";
import { and, asc, eq, inArray, sql } from "drizzle-orm";

import {
  createDefaultVoiceCatalog,
  getDefaultNarratorVoiceId,
  type VoiceCatalogPort,
} from "./voices.ports";
import type {
  AssignCharacterVoiceInput,
  AutoCastVolumeInput,
  ListVolumeCharactersInput,
  VoiceProfile,
  VolumeCharacterRosterItem,
} from "./voices.schemas";

export type VoiceVolumeRecord = {
  id: string;
  userId: string;
  title: string;
};

export type VoiceCharacterRecord = {
  id: string;
  volumeId: string;
  userId: string;
  name: string;
  description: string | null;
  voiceId: string | null;
};

export interface VoicesRepository {
  findVolume(volumeId: string, userId: string): Promise<VoiceVolumeRecord | null>;
  listVolumeCharactersWithBubbleCounts(
    volumeId: string,
    userId: string,
  ): Promise<VolumeCharacterRosterItem[]>;
  findCharacter(characterId: string, userId: string): Promise<VoiceCharacterRecord | null>;
  updateCharacterVoice(
    characterId: string,
    userId: string,
    voiceId: string | null,
  ): Promise<VoiceCharacterRecord | null>;
}

export type VoicesServiceContext = {
  db: Database;
  userId: string;
  voiceCatalog?: VoiceCatalogPort;
  repo?: VoicesRepository;
};

export function sortCharacterRoster(
  items: readonly VolumeCharacterRosterItem[],
): VolumeCharacterRosterItem[] {
  return [...items].sort((a, b) => {
    if (b.bubbleCount !== a.bubbleCount) {
      return b.bubbleCount - a.bubbleCount;
    }
    const nameOrder = a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    if (nameOrder !== 0) {
      return nameOrder;
    }
    return a.id.localeCompare(b.id);
  });
}

export function createDrizzleVoicesRepository(db: Database): VoicesRepository {
  return {
    async findVolume(volumeId, userId) {
      const rows = await db
        .select({
          id: volume.id,
          userId: volume.userId,
          title: volume.title,
        })
        .from(volume)
        .where(and(eq(volume.id, volumeId), eq(volume.userId, userId)))
        .limit(1);
      return rows[0] ?? null;
    },

    async listVolumeCharactersWithBubbleCounts(volumeId, userId) {
      const characters = await db
        .select({
          id: character.id,
          volumeId: character.volumeId,
          name: character.name,
          description: character.description,
          voiceId: character.voiceId,
        })
        .from(character)
        .where(and(eq(character.volumeId, volumeId), eq(character.userId, userId)))
        .orderBy(asc(character.name));

      if (characters.length === 0) {
        return [];
      }

      const characterIds = characters.map((item) => item.id);
      const counts = await db
        .select({
          characterId: speechBubble.characterId,
          count: sql<number>`cast(count(*) as integer)`,
        })
        .from(speechBubble)
        .where(
          and(eq(speechBubble.userId, userId), inArray(speechBubble.characterId, characterIds)),
        )
        .groupBy(speechBubble.characterId);

      const countByCharacterId = new Map<string, number>();
      for (const row of counts) {
        if (row.characterId) {
          countByCharacterId.set(row.characterId, Number(row.count));
        }
      }

      return sortCharacterRoster(
        characters.map((item) => ({
          id: item.id,
          volumeId: item.volumeId,
          name: item.name,
          description: item.description,
          voiceId: item.voiceId,
          bubbleCount: countByCharacterId.get(item.id) ?? 0,
        })),
      );
    },

    async findCharacter(characterId, userId) {
      const rows = await db
        .select({
          id: character.id,
          volumeId: character.volumeId,
          userId: character.userId,
          name: character.name,
          description: character.description,
          voiceId: character.voiceId,
        })
        .from(character)
        .where(and(eq(character.id, characterId), eq(character.userId, userId)))
        .limit(1);
      return rows[0] ?? null;
    },

    async updateCharacterVoice(characterId, userId, voiceId) {
      await db
        .update(character)
        .set({ voiceId })
        .where(and(eq(character.id, characterId), eq(character.userId, userId)));
      return this.findCharacter(characterId, userId);
    },
  };
}

function getRepo(ctx: VoicesServiceContext): VoicesRepository {
  return ctx.repo ?? createDrizzleVoicesRepository(ctx.db);
}

function getCatalog(ctx: VoicesServiceContext): VoiceCatalogPort {
  return ctx.voiceCatalog ?? createDefaultVoiceCatalog();
}

export async function listVoices(ctx: VoicesServiceContext): Promise<VoiceProfile[]> {
  return getCatalog(ctx).listVoices();
}

export async function listVolumeCharacters(
  ctx: VoicesServiceContext,
  input: ListVolumeCharactersInput,
): Promise<{
  volumeId: string;
  narratorVoiceId: string;
  characters: VolumeCharacterRosterItem[];
}> {
  const repo = getRepo(ctx);
  const ownedVolume = await repo.findVolume(input.volumeId, ctx.userId);
  if (!ownedVolume) {
    throw new ORPCError("NOT_FOUND", {
      message: "Volume not found",
    });
  }

  const [voices, characters] = await Promise.all([
    listVoices(ctx),
    repo.listVolumeCharactersWithBubbleCounts(input.volumeId, ctx.userId),
  ]);

  return {
    volumeId: ownedVolume.id,
    narratorVoiceId: getDefaultNarratorVoiceId(voices),
    characters: sortCharacterRoster(characters),
  };
}

export async function assignCharacterVoice(
  ctx: VoicesServiceContext,
  input: AssignCharacterVoiceInput,
): Promise<VoiceCharacterRecord> {
  const repo = getRepo(ctx);
  const target = await repo.findCharacter(input.characterId, ctx.userId);
  if (!target) {
    throw new ORPCError("NOT_FOUND", {
      message: "Character not found",
    });
  }

  if (input.voiceId !== null) {
    const voices = await listVoices(ctx);
    const validVoice = voices.some((voice) => voice.voiceId === input.voiceId);
    if (!validVoice) {
      throw new ORPCError("BAD_REQUEST", {
        message: "Voice ID is not in the available voice catalog",
      });
    }
  }

  const updated = await repo.updateCharacterVoice(input.characterId, ctx.userId, input.voiceId);
  if (!updated) {
    throw new ORPCError("NOT_FOUND", {
      message: "Character not found",
    });
  }
  return updated;
}

export async function autoCastVolumeCharacters(
  ctx: VoicesServiceContext,
  input: AutoCastVolumeInput,
): Promise<{
  volumeId: string;
  narratorVoiceId: string;
  updatedCount: number;
  characters: VolumeCharacterRosterItem[];
}> {
  const repo = getRepo(ctx);
  const ownedVolume = await repo.findVolume(input.volumeId, ctx.userId);
  if (!ownedVolume) {
    throw new ORPCError("NOT_FOUND", {
      message: "Volume not found",
    });
  }

  const voices = await listVoices(ctx);
  if (voices.length === 0) {
    throw new ORPCError("INTERNAL_SERVER_ERROR", {
      message: "Voice catalog is empty",
    });
  }

  const narratorVoiceId = getDefaultNarratorVoiceId(voices);
  const nonNarratorVoices = voices.filter((voice) => voice.voiceId !== narratorVoiceId);
  const castPool = nonNarratorVoices.length > 0 ? nonNarratorVoices : voices;

  const currentRoster = sortCharacterRoster(
    await repo.listVolumeCharactersWithBubbleCounts(input.volumeId, ctx.userId),
  );

  const usedVoiceIds = new Set<string>();
  if (!input.overwrite) {
    for (const item of currentRoster) {
      if (item.voiceId) {
        usedVoiceIds.add(item.voiceId);
      }
    }
  }

  let updatedCount = 0;
  let cycleIndex = 0;
  const updatedRoster: VolumeCharacterRosterItem[] = [];

  for (const item of currentRoster) {
    if (!input.overwrite && item.voiceId !== null) {
      updatedRoster.push(item);
      continue;
    }

    let nextVoiceId: string;
    if (item.name.trim().toLowerCase() === "narrator") {
      nextVoiceId = narratorVoiceId;
    } else {
      const unusedVoice = castPool.find((voice) => !usedVoiceIds.has(voice.voiceId));
      if (unusedVoice) {
        nextVoiceId = unusedVoice.voiceId;
      } else {
        nextVoiceId = castPool[cycleIndex % castPool.length]!.voiceId;
      }
      cycleIndex += 1;
      usedVoiceIds.add(nextVoiceId);
    }

    if (item.voiceId !== nextVoiceId) {
      await repo.updateCharacterVoice(item.id, ctx.userId, nextVoiceId);
      updatedCount += 1;
    }

    updatedRoster.push({
      ...item,
      voiceId: nextVoiceId,
    });
  }

  return {
    volumeId: ownedVolume.id,
    narratorVoiceId,
    updatedCount,
    characters: updatedRoster,
  };
}
