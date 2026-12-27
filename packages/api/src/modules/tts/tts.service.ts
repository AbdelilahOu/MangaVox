import type { Database } from "@MangaVox/db";
import {
  audioAsset,
  bubbleAudio,
  userQuota,
  type BubbleAudioStatus,
} from "@MangaVox/db/schema/audio";
import {
  chapter,
  character,
  page,
  panel,
  speechBubble,
  type ChapterAudioStatus,
  type ChapterStatus,
} from "@MangaVox/db/schema/manga";
import { ORPCError } from "@orpc/server";
import { and, asc, eq, inArray, sql } from "drizzle-orm";

import type { MediaObject, MediaStoragePort } from "../volumes/volumes.ports";
import type { AudioWorkflowPort, TtsPort } from "./tts.ports";
import {
  AUDIO_MPEG_CONTENT_TYPE,
  DEFAULT_FALLBACK_VOICE_ID,
  DEFAULT_MONTHLY_CHAR_LIMIT,
  DEFAULT_MONTHLY_PAGE_LIMIT,
  DEFAULT_NARRATOR_VOICE_ID,
  DEFAULT_TTS_MODEL_ID,
  TIMING_JSON_CONTENT_TYPE,
  audioTimingSchema,
  buildAudioMediaUrl,
  buildAudioR2Key,
  buildAudioTimingUrl,
  buildTimingR2Key,
  computeTtsContentHash,
  normalizeEmotionTag,
  type GetChapterAudioInput,
  type RetryBubbleAudioInput,
  type StartChapterAudioInput,
} from "./tts.schemas";

const MAX_ERROR_MESSAGE_LENGTH = 500;
const IN_ARRAY_CHUNK_SIZE = 50;

function chunkArray<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export type TtsChapterRecord = {
  id: string;
  volumeId: string;
  userId: string;
  title: string;
  chapterNumber: number;
  status: ChapterStatus;
  audioStatus: ChapterAudioStatus;
  audioWorkflowInstanceId: string | null;
  audioErrorMessage: string | null;
};

export type TtsPageRecord = {
  id: string;
  chapterId: string;
  userId: string;
  pageNumber: number;
};

export type TtsPanelRecord = {
  id: string;
  pageId: string;
  userId: string;
  orderIndex: number;
};

export type TtsCharacterRecord = {
  id: string;
  volumeId: string;
  userId: string;
  name: string;
  voiceId: string | null;
};

export type TtsSpeechBubbleRecord = {
  id: string;
  panelId: string;
  pageId: string;
  userId: string;
  characterId: string | null;
  orderIndex: number;
  text: string;
  speakerName: string | null;
  emotion: string | null;
  isNarration: boolean;
};

export type AudioAssetRecord = {
  id: string;
  userId: string;
  contentHash: string;
  voiceId: string;
  modelId: string;
  emotion: string;
  audioR2Key: string;
  timingR2Key: string;
  durationMs: number;
  charCount: number;
  byteSize: number;
};

export type BubbleAudioRecord = {
  id: string;
  speechBubbleId: string;
  chapterId: string;
  pageId: string;
  userId: string;
  audioAssetId: string | null;
  status: BubbleAudioStatus;
  errorMessage: string | null;
};

export type UserQuotaRecord = {
  userId: string;
  monthlyCharLimit: number;
  monthlyCharUsed: number;
  monthlyPageLimit: number;
  monthlyPageUsed: number;
  periodStart: Date;
};

export interface TtsRepository {
  findChapter(chapterId: string, userId: string): Promise<TtsChapterRecord | null>;
  findPage(pageId: string, userId: string): Promise<TtsPageRecord | null>;
  findSpeechBubble(speechBubbleId: string, userId: string): Promise<TtsSpeechBubbleRecord | null>;
  listChapterPages(chapterId: string, userId: string): Promise<TtsPageRecord[]>;
  listPanelsForPages(pageIds: string[], userId: string): Promise<TtsPanelRecord[]>;
  listBubblesForPages(pageIds: string[], userId: string): Promise<TtsSpeechBubbleRecord[]>;
  listVolumeCharacters(volumeId: string, userId: string): Promise<TtsCharacterRecord[]>;
  listBubbleAudiosForChapter(chapterId: string, userId: string): Promise<BubbleAudioRecord[]>;
  findAudioAssetById(audioAssetId: string, userId: string): Promise<AudioAssetRecord | null>;
  findAudioAssetsByIds(audioAssetIds: string[], userId: string): Promise<AudioAssetRecord[]>;
  findAudioAssetByContentHash(
    userId: string,
    contentHash: string,
  ): Promise<AudioAssetRecord | null>;
  findAudioAssetsByContentHashes(
    userId: string,
    contentHashes: string[],
  ): Promise<AudioAssetRecord[]>;
  insertAudioAsset(row: AudioAssetRecord): Promise<AudioAssetRecord>;
  upsertBubbleAudio(row: {
    id: string;
    speechBubbleId: string;
    chapterId: string;
    pageId: string;
    userId: string;
    audioAssetId: string | null;
    status: BubbleAudioStatus;
    errorMessage: string | null;
  }): Promise<void>;
  updateChapterAudioStatus(
    chapterId: string,
    userId: string,
    patch: {
      audioStatus: ChapterAudioStatus;
      audioErrorMessage: string | null;
      audioWorkflowInstanceId?: string | null;
    },
  ): Promise<void>;
  findOrCreateUserQuota(userId: string, now?: Date): Promise<UserQuotaRecord>;
  incrementUserCharUsage(userId: string, charCount: number): Promise<UserQuotaRecord | null>;
}

function getUtcMonthStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
}

export function createDrizzleTtsRepository(db: Database): TtsRepository {
  return {
    async findChapter(chapterId, userId) {
      const rows = await db
        .select({
          id: chapter.id,
          volumeId: chapter.volumeId,
          userId: chapter.userId,
          title: chapter.title,
          chapterNumber: chapter.chapterNumber,
          status: chapter.status,
          audioStatus: chapter.audioStatus,
          audioWorkflowInstanceId: chapter.audioWorkflowInstanceId,
          audioErrorMessage: chapter.audioErrorMessage,
        })
        .from(chapter)
        .where(and(eq(chapter.id, chapterId), eq(chapter.userId, userId)))
        .limit(1);
      return rows[0] ?? null;
    },

    async findPage(pageId, userId) {
      const rows = await db
        .select({
          id: page.id,
          chapterId: page.chapterId,
          userId: page.userId,
          pageNumber: page.pageNumber,
        })
        .from(page)
        .where(and(eq(page.id, pageId), eq(page.userId, userId)))
        .limit(1);
      return rows[0] ?? null;
    },

    async findSpeechBubble(speechBubbleId, userId) {
      const rows = await db
        .select({
          id: speechBubble.id,
          panelId: speechBubble.panelId,
          pageId: speechBubble.pageId,
          userId: speechBubble.userId,
          characterId: speechBubble.characterId,
          orderIndex: speechBubble.orderIndex,
          text: speechBubble.text,
          speakerName: speechBubble.speakerName,
          emotion: speechBubble.emotion,
          isNarration: speechBubble.isNarration,
        })
        .from(speechBubble)
        .where(and(eq(speechBubble.id, speechBubbleId), eq(speechBubble.userId, userId)))
        .limit(1);
      return rows[0] ?? null;
    },

    async listChapterPages(chapterId, userId) {
      return db
        .select({
          id: page.id,
          chapterId: page.chapterId,
          userId: page.userId,
          pageNumber: page.pageNumber,
        })
        .from(page)
        .where(and(eq(page.chapterId, chapterId), eq(page.userId, userId)))
        .orderBy(asc(page.pageNumber));
    },

    async listPanelsForPages(pageIds, userId) {
      if (pageIds.length === 0) return [];
      const results: TtsPanelRecord[] = [];
      for (const pageIdChunk of chunkArray(pageIds, IN_ARRAY_CHUNK_SIZE)) {
        const rows = await db
          .select({
            id: panel.id,
            pageId: panel.pageId,
            userId: panel.userId,
            orderIndex: panel.orderIndex,
          })
          .from(panel)
          .where(and(inArray(panel.pageId, pageIdChunk), eq(panel.userId, userId)))
          .orderBy(asc(panel.orderIndex));
        results.push(...rows);
      }
      if (pageIds.length > IN_ARRAY_CHUNK_SIZE) {
        results.sort((a, b) => a.orderIndex - b.orderIndex);
      }
      return results;
    },

    async listBubblesForPages(pageIds, userId) {
      if (pageIds.length === 0) return [];
      const results: TtsSpeechBubbleRecord[] = [];
      for (const pageIdChunk of chunkArray(pageIds, IN_ARRAY_CHUNK_SIZE)) {
        const rows = await db
          .select({
            id: speechBubble.id,
            panelId: speechBubble.panelId,
            pageId: speechBubble.pageId,
            userId: speechBubble.userId,
            characterId: speechBubble.characterId,
            orderIndex: speechBubble.orderIndex,
            text: speechBubble.text,
            speakerName: speechBubble.speakerName,
            emotion: speechBubble.emotion,
            isNarration: speechBubble.isNarration,
          })
          .from(speechBubble)
          .where(and(inArray(speechBubble.pageId, pageIdChunk), eq(speechBubble.userId, userId)))
          .orderBy(asc(speechBubble.orderIndex));
        results.push(...rows);
      }
      if (pageIds.length > IN_ARRAY_CHUNK_SIZE) {
        results.sort((a, b) => a.orderIndex - b.orderIndex);
      }
      return results;
    },

    async listVolumeCharacters(volumeId, userId) {
      return db
        .select({
          id: character.id,
          volumeId: character.volumeId,
          userId: character.userId,
          name: character.name,
          voiceId: character.voiceId,
        })
        .from(character)
        .where(and(eq(character.volumeId, volumeId), eq(character.userId, userId)))
        .orderBy(asc(character.name));
    },

    async listBubbleAudiosForChapter(chapterId, userId) {
      return db
        .select({
          id: bubbleAudio.id,
          speechBubbleId: bubbleAudio.speechBubbleId,
          chapterId: bubbleAudio.chapterId,
          pageId: bubbleAudio.pageId,
          userId: bubbleAudio.userId,
          audioAssetId: bubbleAudio.audioAssetId,
          status: bubbleAudio.status,
          errorMessage: bubbleAudio.errorMessage,
        })
        .from(bubbleAudio)
        .where(and(eq(bubbleAudio.chapterId, chapterId), eq(bubbleAudio.userId, userId)));
    },

    async findAudioAssetById(audioAssetId, userId) {
      const rows = await db
        .select({
          id: audioAsset.id,
          userId: audioAsset.userId,
          contentHash: audioAsset.contentHash,
          voiceId: audioAsset.voiceId,
          modelId: audioAsset.modelId,
          emotion: audioAsset.emotion,
          audioR2Key: audioAsset.audioR2Key,
          timingR2Key: audioAsset.timingR2Key,
          durationMs: audioAsset.durationMs,
          charCount: audioAsset.charCount,
          byteSize: audioAsset.byteSize,
        })
        .from(audioAsset)
        .where(and(eq(audioAsset.id, audioAssetId), eq(audioAsset.userId, userId)))
        .limit(1);
      return rows[0] ?? null;
    },

    async findAudioAssetsByIds(audioAssetIds, userId) {
      if (audioAssetIds.length === 0) return [];
      const results: AudioAssetRecord[] = [];
      for (const idChunk of chunkArray(audioAssetIds, IN_ARRAY_CHUNK_SIZE)) {
        const rows = await db
          .select({
            id: audioAsset.id,
            userId: audioAsset.userId,
            contentHash: audioAsset.contentHash,
            voiceId: audioAsset.voiceId,
            modelId: audioAsset.modelId,
            emotion: audioAsset.emotion,
            audioR2Key: audioAsset.audioR2Key,
            timingR2Key: audioAsset.timingR2Key,
            durationMs: audioAsset.durationMs,
            charCount: audioAsset.charCount,
            byteSize: audioAsset.byteSize,
          })
          .from(audioAsset)
          .where(and(inArray(audioAsset.id, idChunk), eq(audioAsset.userId, userId)));
        results.push(...rows);
      }
      return results;
    },

    async findAudioAssetByContentHash(userId, contentHash) {
      const rows = await db
        .select({
          id: audioAsset.id,
          userId: audioAsset.userId,
          contentHash: audioAsset.contentHash,
          voiceId: audioAsset.voiceId,
          modelId: audioAsset.modelId,
          emotion: audioAsset.emotion,
          audioR2Key: audioAsset.audioR2Key,
          timingR2Key: audioAsset.timingR2Key,
          durationMs: audioAsset.durationMs,
          charCount: audioAsset.charCount,
          byteSize: audioAsset.byteSize,
        })
        .from(audioAsset)
        .where(and(eq(audioAsset.userId, userId), eq(audioAsset.contentHash, contentHash)))
        .limit(1);
      return rows[0] ?? null;
    },

    async findAudioAssetsByContentHashes(userId, contentHashes) {
      if (contentHashes.length === 0) return [];
      const results: AudioAssetRecord[] = [];
      for (const hashChunk of chunkArray(contentHashes, IN_ARRAY_CHUNK_SIZE)) {
        const rows = await db
          .select({
            id: audioAsset.id,
            userId: audioAsset.userId,
            contentHash: audioAsset.contentHash,
            voiceId: audioAsset.voiceId,
            modelId: audioAsset.modelId,
            emotion: audioAsset.emotion,
            audioR2Key: audioAsset.audioR2Key,
            timingR2Key: audioAsset.timingR2Key,
            durationMs: audioAsset.durationMs,
            charCount: audioAsset.charCount,
            byteSize: audioAsset.byteSize,
          })
          .from(audioAsset)
          .where(and(eq(audioAsset.userId, userId), inArray(audioAsset.contentHash, hashChunk)));
        results.push(...rows);
      }
      return results;
    },

    async insertAudioAsset(row) {
      await db.insert(audioAsset).values(row).onConflictDoNothing();
      const existing = await this.findAudioAssetByContentHash(row.userId, row.contentHash);
      return existing ?? row;
    },

    async upsertBubbleAudio(row) {
      await db
        .insert(bubbleAudio)
        .values(row)
        .onConflictDoUpdate({
          target: bubbleAudio.speechBubbleId,
          set: {
            audioAssetId: row.audioAssetId,
            status: row.status,
            errorMessage: row.errorMessage,
          },
        });
    },

    async updateChapterAudioStatus(chapterId, userId, patch) {
      const updateSet: {
        audioStatus: ChapterAudioStatus;
        audioErrorMessage: string | null;
        audioWorkflowInstanceId?: string | null;
      } = {
        audioStatus: patch.audioStatus,
        audioErrorMessage: patch.audioErrorMessage,
      };
      if (patch.audioWorkflowInstanceId !== undefined) {
        updateSet.audioWorkflowInstanceId = patch.audioWorkflowInstanceId;
      }
      await db
        .update(chapter)
        .set(updateSet)
        .where(and(eq(chapter.id, chapterId), eq(chapter.userId, userId)));
    },

    async findOrCreateUserQuota(userId, now = new Date()) {
      const currentPeriodStart = getUtcMonthStart(now);
      const existingRows = await db
        .select({
          userId: userQuota.userId,
          monthlyCharLimit: userQuota.monthlyCharLimit,
          monthlyCharUsed: userQuota.monthlyCharUsed,
          monthlyPageLimit: userQuota.monthlyPageLimit,
          monthlyPageUsed: userQuota.monthlyPageUsed,
          periodStart: userQuota.periodStart,
        })
        .from(userQuota)
        .where(eq(userQuota.userId, userId))
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        const created: UserQuotaRecord = {
          userId,
          monthlyCharLimit: DEFAULT_MONTHLY_CHAR_LIMIT,
          monthlyCharUsed: 0,
          monthlyPageLimit: DEFAULT_MONTHLY_PAGE_LIMIT,
          monthlyPageUsed: 0,
          periodStart: currentPeriodStart,
        };
        await db.insert(userQuota).values(created).onConflictDoNothing();
        const reloaded = await db
          .select({
            userId: userQuota.userId,
            monthlyCharLimit: userQuota.monthlyCharLimit,
            monthlyCharUsed: userQuota.monthlyCharUsed,
            monthlyPageLimit: userQuota.monthlyPageLimit,
            monthlyPageUsed: userQuota.monthlyPageUsed,
            periodStart: userQuota.periodStart,
          })
          .from(userQuota)
          .where(eq(userQuota.userId, userId))
          .limit(1);
        return reloaded[0] ?? created;
      }

      if (existing.periodStart.getTime() < currentPeriodStart.getTime()) {
        await db
          .update(userQuota)
          .set({
            monthlyCharUsed: 0,
            monthlyPageUsed: 0,
            periodStart: currentPeriodStart,
          })
          .where(eq(userQuota.userId, userId));
        return {
          ...existing,
          monthlyCharUsed: 0,
          monthlyPageUsed: 0,
          periodStart: currentPeriodStart,
        };
      }

      return existing;
    },

    async incrementUserCharUsage(userId, charCount) {
      const updated = await db
        .update(userQuota)
        .set({
          monthlyCharUsed: sql`${userQuota.monthlyCharUsed} + ${charCount}`,
        })
        .where(
          and(
            eq(userQuota.userId, userId),
            sql`${userQuota.monthlyCharUsed} + ${charCount} <= ${userQuota.monthlyCharLimit}`,
          ),
        )
        .returning({
          userId: userQuota.userId,
          monthlyCharLimit: userQuota.monthlyCharLimit,
          monthlyCharUsed: userQuota.monthlyCharUsed,
          monthlyPageLimit: userQuota.monthlyPageLimit,
          monthlyPageUsed: userQuota.monthlyPageUsed,
          periodStart: userQuota.periodStart,
        });
      return updated[0] ?? null;
    },
  };
}

function resolveRepo(db: Database, repo?: TtsRepository): TtsRepository {
  return repo ?? createDrizzleTtsRepository(db);
}

function requireAudioWorkflow(audioWorkflow?: AudioWorkflowPort): AudioWorkflowPort {
  if (!audioWorkflow) {
    throw new ORPCError("INTERNAL_SERVER_ERROR", {
      message: "Audio workflow binding is not configured",
    });
  }
  return audioWorkflow;
}

function requireMediaStorage(mediaStorage?: MediaStoragePort): MediaStoragePort {
  if (!mediaStorage) {
    throw new ORPCError("INTERNAL_SERVER_ERROR", {
      message: "Media storage binding is not configured",
    });
  }
  return mediaStorage;
}

function truncateErrorMessage(message: string): string {
  const trimmed = message.trim();
  if (trimmed.length <= MAX_ERROR_MESSAGE_LENGTH) {
    return trimmed;
  }
  return `${trimmed.slice(0, MAX_ERROR_MESSAGE_LENGTH - 3)}...`;
}

function resolveBubbleVoiceId(
  bubble: Pick<TtsSpeechBubbleRecord, "characterId" | "isNarration">,
  characterVoiceMap: Map<string, string | null>,
): string {
  if (bubble.characterId) {
    const assigned = characterVoiceMap.get(bubble.characterId)?.trim();
    if (assigned) {
      return assigned;
    }
  }
  return bubble.isNarration ? DEFAULT_NARRATOR_VOICE_ID : DEFAULT_FALLBACK_VOICE_ID;
}

type OrderedBubble = TtsSpeechBubbleRecord & {
  pageNumber: number;
  panelOrderIndex: number;
};

function orderChapterBubbles(
  pages: TtsPageRecord[],
  panels: TtsPanelRecord[],
  bubbles: TtsSpeechBubbleRecord[],
): OrderedBubble[] {
  const pageNumberById = new Map<string, number>();
  for (const pageItem of pages) {
    pageNumberById.set(pageItem.id, pageItem.pageNumber);
  }

  const panelOrderById = new Map<string, number>();
  for (const panelItem of panels) {
    panelOrderById.set(panelItem.id, panelItem.orderIndex);
  }

  return bubbles
    .map((bubble) => ({
      ...bubble,
      pageNumber: pageNumberById.get(bubble.pageId) ?? Number.MAX_SAFE_INTEGER,
      panelOrderIndex: panelOrderById.get(bubble.panelId) ?? Number.MAX_SAFE_INTEGER,
    }))
    .sort(
      (a, b) =>
        a.pageNumber - b.pageNumber ||
        a.panelOrderIndex - b.panelOrderIndex ||
        a.orderIndex - b.orderIndex,
    );
}

export type TtsServiceContext = {
  db: Database;
  userId: string;
  audioWorkflow?: AudioWorkflowPort;
  mediaStorage?: MediaStoragePort;
  repo?: TtsRepository;
  modelId?: string;
};

export async function startChapterAudio(ctx: TtsServiceContext, input: StartChapterAudioInput) {
  const repo = resolveRepo(ctx.db, ctx.repo);
  const workflow = requireAudioWorkflow(ctx.audioWorkflow);
  const modelId = ctx.modelId ?? DEFAULT_TTS_MODEL_ID;

  const chapterRow = await repo.findChapter(input.chapterId, ctx.userId);
  if (!chapterRow) {
    throw new ORPCError("NOT_FOUND");
  }

  if (chapterRow.status !== "parsed") {
    throw new ORPCError("BAD_REQUEST", {
      message: "Chapter must be parsed before generating audio",
    });
  }

  if (chapterRow.audioStatus === "queued" || chapterRow.audioStatus === "generating") {
    throw new ORPCError("CONFLICT", {
      message: "Chapter audio generation is already in progress",
    });
  }

  const [pages, characters] = await Promise.all([
    repo.listChapterPages(chapterRow.id, ctx.userId),
    repo.listVolumeCharacters(chapterRow.volumeId, ctx.userId),
  ]);

  const pageIds = pages.map((p) => p.id);
  const [panels, bubbles] = await Promise.all([
    repo.listPanelsForPages(pageIds, ctx.userId),
    repo.listBubblesForPages(pageIds, ctx.userId),
  ]);

  const orderedBubbles = orderChapterBubbles(pages, panels, bubbles).filter(
    (b) => b.text.trim().length > 0,
  );
  if (orderedBubbles.length === 0) {
    throw new ORPCError("BAD_REQUEST", {
      message: "No dialogue bubbles available for audio generation",
    });
  }

  const characterVoiceMap = new Map<string, string | null>();
  for (const charRow of characters) {
    characterVoiceMap.set(charRow.id, charRow.voiceId);
  }

  const bubbleHashes = await Promise.all(
    orderedBubbles.map(async (bubble) => {
      const voiceId = resolveBubbleVoiceId(bubble, characterVoiceMap);
      const contentHash = await computeTtsContentHash({
        text: bubble.text,
        voiceId,
        emotion: bubble.emotion,
        modelId,
      });
      return {
        bubble,
        contentHash,
        charCount: bubble.text.trim().length,
      };
    }),
  );

  const uniqueHashes = Array.from(new Set(bubbleHashes.map((entry) => entry.contentHash)));
  const existingAssets = await repo.findAudioAssetsByContentHashes(ctx.userId, uniqueHashes);
  const cachedHashSet = new Set(existingAssets.map((asset) => asset.contentHash));

  const seenUncachedHashes = new Set<string>();
  let estimatedUncachedChars = 0;
  for (const entry of bubbleHashes) {
    if (cachedHashSet.has(entry.contentHash) || seenUncachedHashes.has(entry.contentHash)) {
      continue;
    }
    seenUncachedHashes.add(entry.contentHash);
    estimatedUncachedChars += entry.charCount;
  }

  if (estimatedUncachedChars > 0) {
    const quota = await repo.findOrCreateUserQuota(ctx.userId);
    if (quota.monthlyCharUsed + estimatedUncachedChars > quota.monthlyCharLimit) {
      throw new ORPCError("TOO_MANY_REQUESTS", {
        message: "Monthly character quota exceeded",
      });
    }
  }

  const { instanceId } = await workflow.enqueueChapterAudio({
    chapterId: chapterRow.id,
    userId: ctx.userId,
  });

  await repo.updateChapterAudioStatus(chapterRow.id, ctx.userId, {
    audioStatus: "queued",
    audioErrorMessage: null,
    audioWorkflowInstanceId: instanceId,
  });

  return {
    chapterId: chapterRow.id,
    audioStatus: "queued" as const,
    workflowInstanceId: instanceId,
    totalBubbles: orderedBubbles.length,
    estimatedUncachedChars,
  };
}

export type ChapterAudioView = {
  chapter: {
    id: string;
    volumeId: string;
    title: string;
    chapterNumber: number;
    status: ChapterStatus;
    audioStatus: ChapterAudioStatus;
    audioWorkflowInstanceId: string | null;
    audioErrorMessage: string | null;
  };
  bubbles: Array<{
    speechBubbleId: string;
    pageId: string;
    pageNumber: number;
    panelId: string;
    orderIndex: number;
    text: string;
    speakerName: string | null;
    characterId: string | null;
    emotion: string | null;
    isNarration: boolean;
    status: BubbleAudioStatus;
    errorMessage: string | null;
    audioAssetId: string | null;
    durationMs: number | null;
    audioUrl: string | null;
    timingUrl: string | null;
  }>;
};

export async function getChapterAudio(
  ctx: Pick<TtsServiceContext, "db" | "userId" | "repo">,
  input: GetChapterAudioInput,
): Promise<ChapterAudioView> {
  const repo = resolveRepo(ctx.db, ctx.repo);

  const chapterRow = await repo.findChapter(input.chapterId, ctx.userId);
  if (!chapterRow) {
    throw new ORPCError("NOT_FOUND");
  }

  const [pages, bubbleAudios] = await Promise.all([
    repo.listChapterPages(chapterRow.id, ctx.userId),
    repo.listBubbleAudiosForChapter(chapterRow.id, ctx.userId),
  ]);

  const pageIds = pages.map((p) => p.id);
  const [panels, bubbles] = await Promise.all([
    repo.listPanelsForPages(pageIds, ctx.userId),
    repo.listBubblesForPages(pageIds, ctx.userId),
  ]);

  const orderedBubbles = orderChapterBubbles(pages, panels, bubbles);

  const bubbleAudioByBubbleId = new Map<string, BubbleAudioRecord>();
  const assetIdSet = new Set<string>();
  for (const row of bubbleAudios) {
    bubbleAudioByBubbleId.set(row.speechBubbleId, row);
    if (row.audioAssetId) {
      assetIdSet.add(row.audioAssetId);
    }
  }

  const assets = await repo.findAudioAssetsByIds(Array.from(assetIdSet), ctx.userId);
  const assetById = new Map<string, AudioAssetRecord>();
  for (const asset of assets) {
    assetById.set(asset.id, asset);
  }

  return {
    chapter: {
      id: chapterRow.id,
      volumeId: chapterRow.volumeId,
      title: chapterRow.title,
      chapterNumber: chapterRow.chapterNumber,
      status: chapterRow.status,
      audioStatus: chapterRow.audioStatus,
      audioWorkflowInstanceId: chapterRow.audioWorkflowInstanceId,
      audioErrorMessage: chapterRow.audioErrorMessage,
    },
    bubbles: orderedBubbles.map((bubble) => {
      const audioRow = bubbleAudioByBubbleId.get(bubble.id);
      const asset = audioRow?.audioAssetId ? assetById.get(audioRow.audioAssetId) : undefined;
      return {
        speechBubbleId: bubble.id,
        pageId: bubble.pageId,
        pageNumber: bubble.pageNumber,
        panelId: bubble.panelId,
        orderIndex: bubble.orderIndex,
        text: bubble.text,
        speakerName: bubble.speakerName,
        characterId: bubble.characterId,
        emotion: bubble.emotion,
        isNarration: bubble.isNarration,
        status: audioRow?.status ?? "pending",
        errorMessage: audioRow?.errorMessage ?? null,
        audioAssetId: asset?.id ?? null,
        durationMs: asset?.durationMs ?? null,
        audioUrl: asset ? buildAudioMediaUrl(asset.id) : null,
        timingUrl: asset ? buildAudioTimingUrl(asset.id) : null,
      };
    }),
  };
}

export async function retryBubbleAudio(ctx: TtsServiceContext, input: RetryBubbleAudioInput) {
  const repo = resolveRepo(ctx.db, ctx.repo);
  const workflow = requireAudioWorkflow(ctx.audioWorkflow);
  const modelId = ctx.modelId ?? DEFAULT_TTS_MODEL_ID;

  const bubbleRow = await repo.findSpeechBubble(input.speechBubbleId, ctx.userId);
  if (!bubbleRow) {
    throw new ORPCError("NOT_FOUND");
  }

  const pageRow = await repo.findPage(bubbleRow.pageId, ctx.userId);
  if (!pageRow) {
    throw new ORPCError("NOT_FOUND");
  }

  const chapterRow = await repo.findChapter(pageRow.chapterId, ctx.userId);
  if (!chapterRow) {
    throw new ORPCError("NOT_FOUND");
  }

  if (chapterRow.status !== "parsed") {
    throw new ORPCError("BAD_REQUEST", {
      message: "Chapter must be parsed before generating audio",
    });
  }

  if (chapterRow.audioStatus === "queued" || chapterRow.audioStatus === "generating") {
    throw new ORPCError("CONFLICT", {
      message: "Chapter audio generation is already in progress",
    });
  }

  const trimmedText = bubbleRow.text.trim();
  if (trimmedText.length === 0) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Speech bubble has no dialogue text to synthesize",
    });
  }

  const characters = await repo.listVolumeCharacters(chapterRow.volumeId, ctx.userId);
  const characterVoiceMap = new Map<string, string | null>();
  for (const charRow of characters) {
    characterVoiceMap.set(charRow.id, charRow.voiceId);
  }

  const voiceId = resolveBubbleVoiceId(bubbleRow, characterVoiceMap);
  const contentHash = await computeTtsContentHash({
    text: trimmedText,
    voiceId,
    emotion: bubbleRow.emotion,
    modelId,
  });

  const cachedAsset = await repo.findAudioAssetByContentHash(ctx.userId, contentHash);
  if (!cachedAsset) {
    const quota = await repo.findOrCreateUserQuota(ctx.userId);
    if (quota.monthlyCharUsed + trimmedText.length > quota.monthlyCharLimit) {
      throw new ORPCError("TOO_MANY_REQUESTS", {
        message: "Monthly character quota exceeded",
      });
    }
  }

  await repo.upsertBubbleAudio({
    id: crypto.randomUUID(),
    speechBubbleId: bubbleRow.id,
    chapterId: chapterRow.id,
    pageId: pageRow.id,
    userId: ctx.userId,
    audioAssetId: null,
    status: "pending",
    errorMessage: null,
  });

  const { instanceId } = await workflow.enqueueChapterAudio({
    chapterId: chapterRow.id,
    userId: ctx.userId,
    bubbleIds: [bubbleRow.id],
  });

  await repo.updateChapterAudioStatus(chapterRow.id, ctx.userId, {
    audioStatus: "queued",
    audioErrorMessage: null,
    audioWorkflowInstanceId: instanceId,
  });

  return {
    chapterId: chapterRow.id,
    speechBubbleId: bubbleRow.id,
    audioStatus: "queued" as const,
    workflowInstanceId: instanceId,
  };
}

export async function getChapterAudioContext(
  db: Database,
  params: {
    chapterId: string;
    userId: string;
    bubbleIds?: string[];
    modelId?: string;
    repo?: TtsRepository;
  },
) {
  const repo = resolveRepo(db, params.repo);
  const modelId = params.modelId ?? DEFAULT_TTS_MODEL_ID;

  const chapterRow = await repo.findChapter(params.chapterId, params.userId);
  if (!chapterRow) {
    throw new ORPCError("NOT_FOUND", { message: "Chapter not found" });
  }

  const [pages, characters] = await Promise.all([
    repo.listChapterPages(chapterRow.id, params.userId),
    repo.listVolumeCharacters(chapterRow.volumeId, params.userId),
  ]);

  const pageIds = pages.map((p) => p.id);
  const [panels, bubbles] = await Promise.all([
    repo.listPanelsForPages(pageIds, params.userId),
    repo.listBubblesForPages(pageIds, params.userId),
  ]);

  const characterVoiceMap = new Map<string, string | null>();
  for (const charRow of characters) {
    characterVoiceMap.set(charRow.id, charRow.voiceId);
  }

  const targetBubbleIdSet = params.bubbleIds ? new Set(params.bubbleIds) : null;
  const orderedBubbles = orderChapterBubbles(pages, panels, bubbles).filter((bubble) => {
    if (bubble.text.trim().length === 0) {
      return false;
    }
    if (targetBubbleIdSet) {
      return targetBubbleIdSet.has(bubble.id);
    }
    return true;
  });

  return {
    chapterId: chapterRow.id,
    volumeId: chapterRow.volumeId,
    bubbles: orderedBubbles.map((bubble) => ({
      speechBubbleId: bubble.id,
      pageId: bubble.pageId,
      text: bubble.text.trim(),
      voiceId: resolveBubbleVoiceId(bubble, characterVoiceMap),
      emotion: bubble.emotion,
      modelId,
    })),
  };
}

export async function synthesizeBubbleWithCache(params: {
  db: Database;
  userId: string;
  chapterId: string;
  pageId: string;
  speechBubbleId: string;
  text: string;
  voiceId: string;
  emotion?: string | null;
  modelId?: string;
  ttsPort: TtsPort;
  mediaStorage: MediaStoragePort;
  repo?: TtsRepository;
}): Promise<{
  audioAssetId: string;
  contentHash: string;
  cacheHit: boolean;
  durationMs: number;
  charCount: number;
}> {
  const repo = resolveRepo(params.db, params.repo);
  const modelId = params.modelId ?? DEFAULT_TTS_MODEL_ID;
  const trimmedText = params.text.trim();
  const normalizedEmotion = normalizeEmotionTag(params.emotion);

  if (!trimmedText) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Speech bubble text is empty",
    });
  }

  const contentHash = await computeTtsContentHash({
    text: trimmedText,
    voiceId: params.voiceId,
    emotion: normalizedEmotion,
    modelId,
  });

  const existingAsset = await repo.findAudioAssetByContentHash(params.userId, contentHash);
  if (existingAsset) {
    await repo.upsertBubbleAudio({
      id: crypto.randomUUID(),
      speechBubbleId: params.speechBubbleId,
      chapterId: params.chapterId,
      pageId: params.pageId,
      userId: params.userId,
      audioAssetId: existingAsset.id,
      status: "ready",
      errorMessage: null,
    });

    return {
      audioAssetId: existingAsset.id,
      contentHash,
      cacheHit: true,
      durationMs: existingAsset.durationMs,
      charCount: existingAsset.charCount,
    };
  }

  const charCount = trimmedText.length;
  const quota = await repo.findOrCreateUserQuota(params.userId);
  if (quota.monthlyCharUsed + charCount > quota.monthlyCharLimit) {
    throw new ORPCError("TOO_MANY_REQUESTS", {
      message: "Monthly character quota exceeded",
    });
  }

  const synthesis = await params.ttsPort.synthesizeWithTimestamps({
    text: trimmedText,
    voiceId: params.voiceId,
    emotion: normalizedEmotion || null,
    modelId,
  });

  const validatedTiming = audioTimingSchema.parse(synthesis.timing);
  const audioR2Key = buildAudioR2Key(params.userId, contentHash);
  const timingR2Key = buildTimingR2Key(params.userId, contentHash);
  const timingBytes = new TextEncoder().encode(JSON.stringify(validatedTiming));

  await Promise.all([
    params.mediaStorage.put(audioR2Key, synthesis.audioBytes, {
      contentType: synthesis.contentType || AUDIO_MPEG_CONTENT_TYPE,
      customMetadata: {
        userId: params.userId,
        contentHash,
      },
    }),
    params.mediaStorage.put(timingR2Key, timingBytes, {
      contentType: TIMING_JSON_CONTENT_TYPE,
      customMetadata: {
        userId: params.userId,
        contentHash,
      },
    }),
  ]);

  const updatedQuota = await repo.incrementUserCharUsage(params.userId, charCount);
  if (!updatedQuota) {
    throw new ORPCError("TOO_MANY_REQUESTS", {
      message: "Monthly character quota exceeded",
    });
  }

  const insertedAsset = await repo.insertAudioAsset({
    id: crypto.randomUUID(),
    userId: params.userId,
    contentHash,
    voiceId: params.voiceId,
    modelId,
    emotion: normalizedEmotion,
    audioR2Key,
    timingR2Key,
    durationMs: validatedTiming.durationMs,
    charCount,
    byteSize: synthesis.audioBytes.byteLength,
  });

  await repo.upsertBubbleAudio({
    id: crypto.randomUUID(),
    speechBubbleId: params.speechBubbleId,
    chapterId: params.chapterId,
    pageId: params.pageId,
    userId: params.userId,
    audioAssetId: insertedAsset.id,
    status: "ready",
    errorMessage: null,
  });

  return {
    audioAssetId: insertedAsset.id,
    contentHash,
    cacheHit: false,
    durationMs: insertedAsset.durationMs,
    charCount,
  };
}

export async function getAudioAssetMedia(
  ctx: Pick<TtsServiceContext, "db" | "userId" | "mediaStorage" | "repo">,
  input: { audioAssetId: string },
): Promise<{ asset: AudioAssetRecord; object: MediaObject }> {
  const repo = resolveRepo(ctx.db, ctx.repo);
  const mediaStorage = requireMediaStorage(ctx.mediaStorage);

  const asset = await repo.findAudioAssetById(input.audioAssetId, ctx.userId);
  if (!asset) {
    throw new ORPCError("NOT_FOUND");
  }

  const object = await mediaStorage.get(asset.audioR2Key);
  if (!object) {
    throw new ORPCError("NOT_FOUND");
  }

  return { asset, object };
}

export async function getAudioAssetTiming(
  ctx: Pick<TtsServiceContext, "db" | "userId" | "mediaStorage" | "repo">,
  input: { audioAssetId: string },
): Promise<{ asset: AudioAssetRecord; object: MediaObject }> {
  const repo = resolveRepo(ctx.db, ctx.repo);
  const mediaStorage = requireMediaStorage(ctx.mediaStorage);

  const asset = await repo.findAudioAssetById(input.audioAssetId, ctx.userId);
  if (!asset) {
    throw new ORPCError("NOT_FOUND");
  }

  const object = await mediaStorage.get(asset.timingR2Key);
  if (!object) {
    throw new ORPCError("NOT_FOUND");
  }

  return { asset, object };
}

export async function markChapterAudioGenerating(
  db: Database,
  params: { chapterId: string; userId: string; repo?: TtsRepository },
): Promise<void> {
  const repo = resolveRepo(db, params.repo);
  await repo.updateChapterAudioStatus(params.chapterId, params.userId, {
    audioStatus: "generating",
    audioErrorMessage: null,
  });
}

export async function markChapterAudioCompleted(
  db: Database,
  params: { chapterId: string; userId: string; repo?: TtsRepository },
): Promise<{
  audioStatus: ChapterAudioStatus;
  readyBubbleCount: number;
  failedBubbleCount: number;
}> {
  const repo = resolveRepo(db, params.repo);
  const bubbleAudios = await repo.listBubbleAudiosForChapter(params.chapterId, params.userId);

  const readyBubbleCount = bubbleAudios.filter((b) => b.status === "ready").length;
  const failedBubbleCount = bubbleAudios.filter((b) => b.status === "failed").length;

  const nextStatus: ChapterAudioStatus = failedBubbleCount > 0 ? "failed" : "ready";
  const errorMessage =
    failedBubbleCount > 0 ? `${failedBubbleCount} bubble(s) failed during audio synthesis` : null;

  await repo.updateChapterAudioStatus(params.chapterId, params.userId, {
    audioStatus: nextStatus,
    audioErrorMessage: errorMessage,
  });

  return {
    audioStatus: nextStatus,
    readyBubbleCount,
    failedBubbleCount,
  };
}

export async function markChapterAudioFailed(
  db: Database,
  params: {
    chapterId: string;
    userId: string;
    errorMessage: string;
    repo?: TtsRepository;
  },
): Promise<void> {
  const repo = resolveRepo(db, params.repo);
  await repo.updateChapterAudioStatus(params.chapterId, params.userId, {
    audioStatus: "failed",
    audioErrorMessage: truncateErrorMessage(params.errorMessage),
  });
}

export async function markBubbleAudioFailed(
  db: Database,
  params: {
    speechBubbleId: string;
    chapterId: string;
    pageId: string;
    userId: string;
    errorMessage: string;
    repo?: TtsRepository;
  },
): Promise<void> {
  const repo = resolveRepo(db, params.repo);
  await repo.upsertBubbleAudio({
    id: crypto.randomUUID(),
    speechBubbleId: params.speechBubbleId,
    chapterId: params.chapterId,
    pageId: params.pageId,
    userId: params.userId,
    audioAssetId: null,
    status: "failed",
    errorMessage: truncateErrorMessage(params.errorMessage),
  });
}
