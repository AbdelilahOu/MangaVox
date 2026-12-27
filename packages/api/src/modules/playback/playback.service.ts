import type { Database } from "@MangaVox/db";
import { audioAsset, bubbleAudio, type BubbleAudioStatus } from "@MangaVox/db/schema/audio";
import {
  chapter,
  page,
  panel,
  speechBubble,
  volume,
  type ChapterAudioStatus,
  type ChapterStatus,
  type PageStatus,
  type ReadingDirection,
} from "@MangaVox/db/schema/manga";
import { ORPCError } from "@orpc/server";
import { and, asc, eq, inArray } from "drizzle-orm";

import { buildAudioMediaUrl, buildAudioTimingUrl } from "../tts/tts.schemas";
import { buildPageMediaPath } from "../volumes/volumes.schemas";
import type {
  ChapterPlaybackManifest,
  GetChapterPlaybackManifestInput,
  PlaybackBubbleAudio,
  UpdateVolumeReadingDirectionInput,
  UpdateVolumeReadingDirectionOutput,
} from "./playback.schemas";

// Cloudflare D1 caps bound parameters per SQL statement at 100.
const IN_QUERY_CHUNK_SIZE = 50;

export type PlaybackVolumeRecord = {
  id: string;
  userId: string;
  title: string;
  readingDirection: ReadingDirection;
};

export type PlaybackChapterRecord = {
  id: string;
  volumeId: string;
  userId: string;
  title: string;
  chapterNumber: number;
  status: ChapterStatus;
  audioStatus: ChapterAudioStatus;
  pageCount: number;
  errorMessage: string | null;
  audioErrorMessage: string | null;
};

export type PlaybackPageRecord = {
  id: string;
  chapterId: string;
  userId: string;
  pageNumber: number;
  width: number | null;
  height: number | null;
  status: PageStatus;
  errorMessage: string | null;
};

export type PlaybackPanelRecord = {
  id: string;
  pageId: string;
  userId: string;
  orderIndex: number;
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
};

export type PlaybackSpeechBubbleRecord = {
  id: string;
  panelId: string;
  pageId: string;
  userId: string;
  characterId: string | null;
  orderIndex: number;
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
  text: string;
  speakerName: string | null;
  emotion: string | null;
  isNarration: boolean;
};

export type PlaybackBubbleAudioRecord = {
  id: string;
  speechBubbleId: string;
  chapterId: string;
  pageId: string;
  userId: string;
  audioAssetId: string | null;
  status: BubbleAudioStatus;
  errorMessage: string | null;
};

export type PlaybackAudioAssetRecord = {
  id: string;
  userId: string;
  durationMs: number;
};

export interface PlaybackRepository {
  findChapter(chapterId: string, userId: string): Promise<PlaybackChapterRecord | null>;
  findVolume(volumeId: string, userId: string): Promise<PlaybackVolumeRecord | null>;
  updateVolumeReadingDirection(
    volumeId: string,
    userId: string,
    readingDirection: ReadingDirection,
  ): Promise<PlaybackVolumeRecord | null>;
  listChapterPages(chapterId: string, userId: string): Promise<PlaybackPageRecord[]>;
  listPanelsForPages(pageIds: string[], userId: string): Promise<PlaybackPanelRecord[]>;
  listBubblesForPages(pageIds: string[], userId: string): Promise<PlaybackSpeechBubbleRecord[]>;
  listBubbleAudiosForChapter(
    chapterId: string,
    userId: string,
  ): Promise<PlaybackBubbleAudioRecord[]>;
  findAudioAssetsByIds(
    audioAssetIds: string[],
    userId: string,
  ): Promise<PlaybackAudioAssetRecord[]>;
}

function chunkIds(ids: readonly string[], chunkSize: number): string[][] {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += chunkSize) {
    chunks.push(ids.slice(i, i + chunkSize));
  }
  return chunks;
}

export function createDrizzlePlaybackRepository(db: Database): PlaybackRepository {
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
          pageCount: chapter.pageCount,
          errorMessage: chapter.errorMessage,
          audioErrorMessage: chapter.audioErrorMessage,
        })
        .from(chapter)
        .where(and(eq(chapter.id, chapterId), eq(chapter.userId, userId)))
        .limit(1);
      return rows[0] ?? null;
    },

    async findVolume(volumeId, userId) {
      const rows = await db
        .select({
          id: volume.id,
          userId: volume.userId,
          title: volume.title,
          readingDirection: volume.readingDirection,
        })
        .from(volume)
        .where(and(eq(volume.id, volumeId), eq(volume.userId, userId)))
        .limit(1);
      return rows[0] ?? null;
    },

    async updateVolumeReadingDirection(volumeId, userId, readingDirection) {
      const rows = await db
        .update(volume)
        .set({ readingDirection })
        .where(and(eq(volume.id, volumeId), eq(volume.userId, userId)))
        .returning({
          id: volume.id,
          userId: volume.userId,
          title: volume.title,
          readingDirection: volume.readingDirection,
        });
      return rows[0] ?? null;
    },

    async listChapterPages(chapterId, userId) {
      return db
        .select({
          id: page.id,
          chapterId: page.chapterId,
          userId: page.userId,
          pageNumber: page.pageNumber,
          width: page.width,
          height: page.height,
          status: page.status,
          errorMessage: page.errorMessage,
        })
        .from(page)
        .where(and(eq(page.chapterId, chapterId), eq(page.userId, userId)))
        .orderBy(asc(page.pageNumber));
    },

    async listPanelsForPages(pageIds, userId) {
      if (pageIds.length === 0) return [];
      const results: PlaybackPanelRecord[] = [];
      for (const chunk of chunkIds(pageIds, IN_QUERY_CHUNK_SIZE)) {
        const rows = await db
          .select({
            id: panel.id,
            pageId: panel.pageId,
            userId: panel.userId,
            orderIndex: panel.orderIndex,
            boxX: panel.boxX,
            boxY: panel.boxY,
            boxW: panel.boxW,
            boxH: panel.boxH,
          })
          .from(panel)
          .where(and(inArray(panel.pageId, chunk), eq(panel.userId, userId)))
          .orderBy(asc(panel.orderIndex));
        results.push(...rows);
      }
      return results;
    },

    async listBubblesForPages(pageIds, userId) {
      if (pageIds.length === 0) return [];
      const results: PlaybackSpeechBubbleRecord[] = [];
      for (const chunk of chunkIds(pageIds, IN_QUERY_CHUNK_SIZE)) {
        const rows = await db
          .select({
            id: speechBubble.id,
            panelId: speechBubble.panelId,
            pageId: speechBubble.pageId,
            userId: speechBubble.userId,
            characterId: speechBubble.characterId,
            orderIndex: speechBubble.orderIndex,
            boxX: speechBubble.boxX,
            boxY: speechBubble.boxY,
            boxW: speechBubble.boxW,
            boxH: speechBubble.boxH,
            text: speechBubble.text,
            speakerName: speechBubble.speakerName,
            emotion: speechBubble.emotion,
            isNarration: speechBubble.isNarration,
          })
          .from(speechBubble)
          .where(and(inArray(speechBubble.pageId, chunk), eq(speechBubble.userId, userId)))
          .orderBy(asc(speechBubble.orderIndex));
        results.push(...rows);
      }
      return results;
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

    async findAudioAssetsByIds(audioAssetIds, userId) {
      if (audioAssetIds.length === 0) return [];
      const results: PlaybackAudioAssetRecord[] = [];
      for (const chunk of chunkIds(audioAssetIds, IN_QUERY_CHUNK_SIZE)) {
        const rows = await db
          .select({
            id: audioAsset.id,
            userId: audioAsset.userId,
            durationMs: audioAsset.durationMs,
          })
          .from(audioAsset)
          .where(and(inArray(audioAsset.id, chunk), eq(audioAsset.userId, userId)));
        results.push(...rows);
      }
      return results;
    },
  };
}

export type PlaybackServiceContext = {
  db: Database;
  userId: string;
  repo?: PlaybackRepository;
};

function resolveRepo(db: Database, repo?: PlaybackRepository): PlaybackRepository {
  return repo ?? createDrizzlePlaybackRepository(db);
}

function buildBubbleAudioView(
  audioRow: PlaybackBubbleAudioRecord | undefined,
  assetById: ReadonlyMap<string, PlaybackAudioAssetRecord>,
): PlaybackBubbleAudio {
  if (!audioRow) {
    return {
      status: "idle",
      audioAssetId: null,
      audioUrl: null,
      timingUrl: null,
      durationMs: null,
      errorMessage: null,
    };
  }

  const asset = audioRow.audioAssetId ? assetById.get(audioRow.audioAssetId) : undefined;
  return {
    status: audioRow.status,
    audioAssetId: asset?.id ?? null,
    audioUrl: asset ? buildAudioMediaUrl(asset.id) : null,
    timingUrl: asset ? buildAudioTimingUrl(asset.id) : null,
    durationMs: asset?.durationMs ?? null,
    errorMessage: audioRow.errorMessage,
  };
}

export async function getChapterPlaybackManifest(
  ctx: PlaybackServiceContext,
  input: GetChapterPlaybackManifestInput,
): Promise<ChapterPlaybackManifest> {
  const repo = resolveRepo(ctx.db, ctx.repo);

  const chapterRow = await repo.findChapter(input.chapterId, ctx.userId);
  if (!chapterRow) {
    throw new ORPCError("NOT_FOUND");
  }

  const volumeRow = await repo.findVolume(chapterRow.volumeId, ctx.userId);
  if (!volumeRow) {
    throw new ORPCError("NOT_FOUND");
  }

  const [rawPages, bubbleAudios] = await Promise.all([
    repo.listChapterPages(chapterRow.id, ctx.userId),
    repo.listBubbleAudiosForChapter(chapterRow.id, ctx.userId),
  ]);

  const sortedPages = [...rawPages].sort((a, b) => a.pageNumber - b.pageNumber);
  const pageIds = sortedPages.map((p) => p.id);

  const bubbleAudioByBubbleId = new Map<string, PlaybackBubbleAudioRecord>();
  const assetIdSet = new Set<string>();
  for (const row of bubbleAudios) {
    bubbleAudioByBubbleId.set(row.speechBubbleId, row);
    if (row.audioAssetId) {
      assetIdSet.add(row.audioAssetId);
    }
  }

  const [panels, bubbles, assets] = await Promise.all([
    repo.listPanelsForPages(pageIds, ctx.userId),
    repo.listBubblesForPages(pageIds, ctx.userId),
    repo.findAudioAssetsByIds(Array.from(assetIdSet), ctx.userId),
  ]);

  const assetById = new Map<string, PlaybackAudioAssetRecord>();
  for (const asset of assets) {
    assetById.set(asset.id, asset);
  }

  const bubblesByPanelId = new Map<string, PlaybackSpeechBubbleRecord[]>();
  for (const bubbleRow of bubbles) {
    const existing = bubblesByPanelId.get(bubbleRow.panelId);
    if (existing) {
      existing.push(bubbleRow);
    } else {
      bubblesByPanelId.set(bubbleRow.panelId, [bubbleRow]);
    }
  }
  for (const list of bubblesByPanelId.values()) {
    list.sort((a, b) => a.orderIndex - b.orderIndex);
  }

  const panelsByPageId = new Map<string, PlaybackPanelRecord[]>();
  for (const panelRow of panels) {
    const existing = panelsByPageId.get(panelRow.pageId);
    if (existing) {
      existing.push(panelRow);
    } else {
      panelsByPageId.set(panelRow.pageId, [panelRow]);
    }
  }
  for (const list of panelsByPageId.values()) {
    list.sort((a, b) => a.orderIndex - b.orderIndex);
  }

  return {
    volume: {
      id: volumeRow.id,
      title: volumeRow.title,
      readingDirection: volumeRow.readingDirection,
    },
    chapter: {
      id: chapterRow.id,
      title: chapterRow.title,
      chapterNumber: chapterRow.chapterNumber,
      status: chapterRow.status,
      audioStatus: chapterRow.audioStatus,
      pageCount: chapterRow.pageCount,
      errorMessage: chapterRow.errorMessage,
      audioErrorMessage: chapterRow.audioErrorMessage,
    },
    pages: sortedPages.map((pageRow) => {
      const pagePanels = panelsByPageId.get(pageRow.id) ?? [];
      return {
        id: pageRow.id,
        pageNumber: pageRow.pageNumber,
        imageUrl: buildPageMediaPath(pageRow.id),
        width: pageRow.width,
        height: pageRow.height,
        status: pageRow.status,
        errorMessage: pageRow.errorMessage,
        panels: pagePanels.map((panelRow) => {
          const panelBubbles = bubblesByPanelId.get(panelRow.id) ?? [];
          return {
            id: panelRow.id,
            orderIndex: panelRow.orderIndex,
            box: {
              x: panelRow.boxX,
              y: panelRow.boxY,
              w: panelRow.boxW,
              h: panelRow.boxH,
            },
            bubbles: panelBubbles.map((bubbleRow) => ({
              id: bubbleRow.id,
              panelId: bubbleRow.panelId,
              pageId: bubbleRow.pageId,
              orderIndex: bubbleRow.orderIndex,
              box: {
                x: bubbleRow.boxX,
                y: bubbleRow.boxY,
                w: bubbleRow.boxW,
                h: bubbleRow.boxH,
              },
              text: bubbleRow.text,
              speakerName: bubbleRow.speakerName,
              characterId: bubbleRow.characterId,
              emotion: bubbleRow.emotion,
              isNarration: bubbleRow.isNarration,
              audio: buildBubbleAudioView(bubbleAudioByBubbleId.get(bubbleRow.id), assetById),
            })),
          };
        }),
      };
    }),
  };
}

export async function updateVolumeReadingDirection(
  ctx: PlaybackServiceContext,
  input: UpdateVolumeReadingDirectionInput,
): Promise<UpdateVolumeReadingDirectionOutput> {
  const repo = resolveRepo(ctx.db, ctx.repo);

  const updated = await repo.updateVolumeReadingDirection(
    input.volumeId,
    ctx.userId,
    input.readingDirection,
  );
  if (!updated) {
    throw new ORPCError("NOT_FOUND");
  }

  return {
    id: updated.id,
    title: updated.title,
    readingDirection: updated.readingDirection,
  };
}
