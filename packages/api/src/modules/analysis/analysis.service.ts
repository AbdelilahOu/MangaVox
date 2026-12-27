import type { Database } from "@MangaVox/db";
import {
  chapter,
  character,
  page,
  panel,
  speechBubble,
  volume,
  type ChapterStatus,
  type PageStatus,
  type ReadingDirection,
} from "@MangaVox/db/schema/manga";
import { ORPCError } from "@orpc/server";
import { and, asc, eq, inArray } from "drizzle-orm";

import type { ChapterWorkflowPort } from "./analysis.ports";
import {
  normalizePageAnalysisOrder,
  pageAnalysisSchema,
  type GetChapterAnalysisInput,
  type NormalizedBox,
  type PageAnalysisResult,
  type RetryChapterParseInput,
  type RetryPageParseInput,
  type StartChapterParseInput,
} from "./analysis.schemas";

const MAX_ERROR_MESSAGE_LENGTH = 500;
export const CHARACTER_INSERT_CHUNK_SIZE = 10;
export const PANEL_INSERT_CHUNK_SIZE = 10;
export const SPEECH_BUBBLE_INSERT_CHUNK_SIZE = 6;
const IN_ARRAY_CHUNK_SIZE = 50;

export function chunkArray<T>(items: readonly T[], size: number): T[][] {
  if (!Number.isInteger(size) || size <= 0) {
    throw new RangeError("Chunk size must be a positive integer");
  }
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export type VolumeRecord = {
  id: string;
  userId: string;
  readingDirection: ReadingDirection;
};

export type ChapterRecord = {
  id: string;
  volumeId: string;
  userId: string;
  title: string;
  chapterNumber: number;
  status: ChapterStatus;
  pageCount: number;
  errorMessage: string | null;
  workflowInstanceId: string | null;
};

export type PageRecord = {
  id: string;
  chapterId: string;
  userId: string;
  pageNumber: number;
  r2Key: string;
  width: number | null;
  height: number | null;
  status: PageStatus;
  errorMessage: string | null;
};

export type PanelRecord = {
  id: string;
  pageId: string;
  userId: string;
  orderIndex: number;
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
};

export type CharacterRecord = {
  id: string;
  volumeId: string;
  userId: string;
  name: string;
  description: string | null;
  voiceId: string | null;
};

export type SpeechBubbleRecord = {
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

export interface AnalysisRepository {
  findChapter(chapterId: string, userId: string): Promise<ChapterRecord | null>;
  findVolume(volumeId: string, userId: string): Promise<VolumeRecord | null>;
  findPage(pageId: string, userId: string): Promise<PageRecord | null>;
  listChapterPages(chapterId: string, userId: string): Promise<PageRecord[]>;
  listVolumeCharacters(volumeId: string, userId: string): Promise<CharacterRecord[]>;
  listPanelsForPages(pageIds: string[], userId: string): Promise<PanelRecord[]>;
  listBubblesForPages(pageIds: string[], userId: string): Promise<SpeechBubbleRecord[]>;
  updateChapterStatus(
    chapterId: string,
    userId: string,
    patch: {
      status: ChapterStatus;
      errorMessage: string | null;
      workflowInstanceId?: string | null;
    },
  ): Promise<void>;
  updatePageStatus(
    pageId: string,
    userId: string,
    patch: { status: PageStatus; errorMessage: string | null },
  ): Promise<void>;
  resetFailedPagesToUploaded(chapterId: string, userId: string): Promise<number>;
  insertCharacters(
    rows: Array<{ id: string; volumeId: string; userId: string; name: string }>,
  ): Promise<void>;
  replacePagePanelsAndBubbles(params: {
    pageId: string;
    userId: string;
    panels: PanelRecord[];
    bubbles: SpeechBubbleRecord[];
  }): Promise<void>;
}

export function createDrizzleAnalysisRepository(db: Database): AnalysisRepository {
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
          pageCount: chapter.pageCount,
          errorMessage: chapter.errorMessage,
          workflowInstanceId: chapter.workflowInstanceId,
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
          readingDirection: volume.readingDirection,
        })
        .from(volume)
        .where(and(eq(volume.id, volumeId), eq(volume.userId, userId)))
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
          r2Key: page.r2Key,
          width: page.width,
          height: page.height,
          status: page.status,
          errorMessage: page.errorMessage,
        })
        .from(page)
        .where(and(eq(page.id, pageId), eq(page.userId, userId)))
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
          r2Key: page.r2Key,
          width: page.width,
          height: page.height,
          status: page.status,
          errorMessage: page.errorMessage,
        })
        .from(page)
        .where(and(eq(page.chapterId, chapterId), eq(page.userId, userId)))
        .orderBy(asc(page.pageNumber));
    },

    async listVolumeCharacters(volumeId, userId) {
      return db
        .select({
          id: character.id,
          volumeId: character.volumeId,
          userId: character.userId,
          name: character.name,
          description: character.description,
          voiceId: character.voiceId,
        })
        .from(character)
        .where(and(eq(character.volumeId, volumeId), eq(character.userId, userId)))
        .orderBy(asc(character.name));
    },

    async listPanelsForPages(pageIds, userId) {
      if (pageIds.length === 0) return [];
      const results: PanelRecord[] = [];
      for (const pageIdChunk of chunkArray(pageIds, IN_ARRAY_CHUNK_SIZE)) {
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
      const results: SpeechBubbleRecord[] = [];
      for (const pageIdChunk of chunkArray(pageIds, IN_ARRAY_CHUNK_SIZE)) {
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
          .where(and(inArray(speechBubble.pageId, pageIdChunk), eq(speechBubble.userId, userId)))
          .orderBy(asc(speechBubble.orderIndex));
        results.push(...rows);
      }
      if (pageIds.length > IN_ARRAY_CHUNK_SIZE) {
        results.sort((a, b) => a.orderIndex - b.orderIndex);
      }
      return results;
    },

    async updateChapterStatus(chapterId, userId, patch) {
      const updateSet: {
        status: ChapterStatus;
        errorMessage: string | null;
        workflowInstanceId?: string | null;
      } = {
        status: patch.status,
        errorMessage: patch.errorMessage,
      };
      if (patch.workflowInstanceId !== undefined) {
        updateSet.workflowInstanceId = patch.workflowInstanceId;
      }
      await db
        .update(chapter)
        .set(updateSet)
        .where(and(eq(chapter.id, chapterId), eq(chapter.userId, userId)));
    },

    async updatePageStatus(pageId, userId, patch) {
      await db
        .update(page)
        .set({
          status: patch.status,
          errorMessage: patch.errorMessage,
        })
        .where(and(eq(page.id, pageId), eq(page.userId, userId)));
    },

    async resetFailedPagesToUploaded(chapterId, userId) {
      const failedPages = await db
        .select({ id: page.id })
        .from(page)
        .where(
          and(eq(page.chapterId, chapterId), eq(page.userId, userId), eq(page.status, "failed")),
        );
      if (failedPages.length === 0) {
        return 0;
      }
      await db
        .update(page)
        .set({ status: "uploaded", errorMessage: null })
        .where(
          and(eq(page.chapterId, chapterId), eq(page.userId, userId), eq(page.status, "failed")),
        );
      return failedPages.length;
    },

    async insertCharacters(rows) {
      for (const characterChunk of chunkArray(rows, CHARACTER_INSERT_CHUNK_SIZE)) {
        await db.insert(character).values(characterChunk).onConflictDoNothing();
      }
    },

    async replacePagePanelsAndBubbles({ pageId, userId, panels: nextPanels, bubbles }) {
      await db
        .delete(speechBubble)
        .where(and(eq(speechBubble.pageId, pageId), eq(speechBubble.userId, userId)));
      await db.delete(panel).where(and(eq(panel.pageId, pageId), eq(panel.userId, userId)));

      for (const panelChunk of chunkArray(nextPanels, PANEL_INSERT_CHUNK_SIZE)) {
        await db.insert(panel).values(panelChunk);
      }
      for (const bubbleChunk of chunkArray(bubbles, SPEECH_BUBBLE_INSERT_CHUNK_SIZE)) {
        await db.insert(speechBubble).values(bubbleChunk);
      }
    },
  };
}

function truncateErrorMessage(message: string): string {
  const trimmed = message.trim();
  if (trimmed.length <= MAX_ERROR_MESSAGE_LENGTH) {
    return trimmed;
  }
  return `${trimmed.slice(0, MAX_ERROR_MESSAGE_LENGTH - 3)}...`;
}

function resolveRepo(db: Database, repo?: AnalysisRepository): AnalysisRepository {
  return repo ?? createDrizzleAnalysisRepository(db);
}

function requireWorkflow(chapterWorkflow?: ChapterWorkflowPort): ChapterWorkflowPort {
  if (!chapterWorkflow) {
    throw new ORPCError("INTERNAL_SERVER_ERROR", {
      message: "Chapter workflow binding is not configured",
    });
  }
  return chapterWorkflow;
}

export type AnalysisServiceContext = {
  db: Database;
  userId: string;
  chapterWorkflow?: ChapterWorkflowPort;
  repo?: AnalysisRepository;
};

export async function startChapterParse(
  ctx: AnalysisServiceContext,
  input: StartChapterParseInput,
) {
  const repo = resolveRepo(ctx.db, ctx.repo);
  const workflow = requireWorkflow(ctx.chapterWorkflow);

  const chapterRow = await repo.findChapter(input.chapterId, ctx.userId);
  if (!chapterRow) {
    throw new ORPCError("NOT_FOUND");
  }

  if (
    chapterRow.status === "parsing" ||
    (chapterRow.status === "queued" && Boolean(chapterRow.workflowInstanceId))
  ) {
    throw new ORPCError("CONFLICT", {
      message: "Chapter parsing is already in progress",
    });
  }

  const pages = await repo.listChapterPages(chapterRow.id, ctx.userId);
  const parseablePages = pages.filter((p) => p.status === "uploaded" || p.status === "failed");
  if (parseablePages.length === 0) {
    throw new ORPCError("BAD_REQUEST", {
      message: "No uploaded pages are ready for parsing",
    });
  }

  const { instanceId } = await workflow.enqueueChapterParse({
    chapterId: chapterRow.id,
    userId: ctx.userId,
  });

  await repo.updateChapterStatus(chapterRow.id, ctx.userId, {
    status: "queued",
    errorMessage: null,
    workflowInstanceId: instanceId,
  });

  return {
    chapterId: chapterRow.id,
    status: "queued" as const,
    workflowInstanceId: instanceId,
  };
}

export async function retryChapterParse(
  ctx: AnalysisServiceContext,
  input: RetryChapterParseInput,
) {
  const repo = resolveRepo(ctx.db, ctx.repo);
  const workflow = requireWorkflow(ctx.chapterWorkflow);

  const chapterRow = await repo.findChapter(input.chapterId, ctx.userId);
  if (!chapterRow) {
    throw new ORPCError("NOT_FOUND");
  }

  if (chapterRow.status === "queued" || chapterRow.status === "parsing") {
    throw new ORPCError("CONFLICT", {
      message: "Chapter parsing is already in progress",
    });
  }

  await repo.resetFailedPagesToUploaded(chapterRow.id, ctx.userId);

  const pages = await repo.listChapterPages(chapterRow.id, ctx.userId);
  const parseablePages = pages.filter((p) => p.status === "uploaded" || p.status === "failed");
  if (parseablePages.length === 0) {
    throw new ORPCError("BAD_REQUEST", {
      message: "No failed or uploaded pages available to retry",
    });
  }

  const { instanceId } = await workflow.enqueueChapterParse({
    chapterId: chapterRow.id,
    userId: ctx.userId,
  });

  await repo.updateChapterStatus(chapterRow.id, ctx.userId, {
    status: "queued",
    errorMessage: null,
    workflowInstanceId: instanceId,
  });

  return {
    chapterId: chapterRow.id,
    status: "queued" as const,
    workflowInstanceId: instanceId,
  };
}

export async function retryPageParse(ctx: AnalysisServiceContext, input: RetryPageParseInput) {
  const repo = resolveRepo(ctx.db, ctx.repo);
  const workflow = requireWorkflow(ctx.chapterWorkflow);

  const pageRow = await repo.findPage(input.pageId, ctx.userId);
  if (!pageRow) {
    throw new ORPCError("NOT_FOUND");
  }

  const chapterRow = await repo.findChapter(pageRow.chapterId, ctx.userId);
  if (!chapterRow) {
    throw new ORPCError("NOT_FOUND");
  }

  if (chapterRow.status === "queued" || chapterRow.status === "parsing") {
    throw new ORPCError("CONFLICT", {
      message: "Chapter parsing is already in progress",
    });
  }

  if (pageRow.status === "pending") {
    throw new ORPCError("BAD_REQUEST", {
      message: "Page has not finished uploading",
    });
  }

  await repo.updatePageStatus(pageRow.id, ctx.userId, {
    status: "uploaded",
    errorMessage: null,
  });

  const { instanceId } = await workflow.enqueueChapterParse({
    chapterId: chapterRow.id,
    userId: ctx.userId,
    pageIds: [pageRow.id],
  });

  await repo.updateChapterStatus(chapterRow.id, ctx.userId, {
    status: "queued",
    errorMessage: null,
    workflowInstanceId: instanceId,
  });

  return {
    chapterId: chapterRow.id,
    pageId: pageRow.id,
    status: "queued" as const,
    workflowInstanceId: instanceId,
  };
}

export type ChapterAnalysisView = {
  chapter: {
    id: string;
    volumeId: string;
    title: string;
    chapterNumber: number;
    status: ChapterStatus;
    pageCount: number;
    errorMessage: string | null;
    workflowInstanceId: string | null;
  };
  readingDirection: ReadingDirection;
  characters: Array<{
    id: string;
    name: string;
    description: string | null;
    voiceId: string | null;
  }>;
  pages: Array<{
    id: string;
    pageNumber: number;
    status: PageStatus;
    errorMessage: string | null;
    width: number | null;
    height: number | null;
    panels: Array<{
      id: string;
      orderIndex: number;
      box: NormalizedBox;
      bubbles: Array<{
        id: string;
        orderIndex: number;
        box: NormalizedBox;
        text: string;
        speakerName: string | null;
        characterId: string | null;
        emotion: string | null;
        isNarration: boolean;
      }>;
    }>;
  }>;
};

export async function getChapterAnalysis(
  ctx: Pick<AnalysisServiceContext, "db" | "userId" | "repo">,
  input: GetChapterAnalysisInput,
): Promise<ChapterAnalysisView> {
  const repo = resolveRepo(ctx.db, ctx.repo);

  const chapterRow = await repo.findChapter(input.chapterId, ctx.userId);
  if (!chapterRow) {
    throw new ORPCError("NOT_FOUND");
  }

  const volumeRow = await repo.findVolume(chapterRow.volumeId, ctx.userId);
  if (!volumeRow) {
    throw new ORPCError("NOT_FOUND");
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

  const bubblesByPanel = new Map<string, SpeechBubbleRecord[]>();
  for (const bubbleRow of bubbles) {
    const existing = bubblesByPanel.get(bubbleRow.panelId);
    if (existing) {
      existing.push(bubbleRow);
    } else {
      bubblesByPanel.set(bubbleRow.panelId, [bubbleRow]);
    }
  }

  const panelsByPage = new Map<string, PanelRecord[]>();
  for (const panelRow of panels) {
    const existing = panelsByPage.get(panelRow.pageId);
    if (existing) {
      existing.push(panelRow);
    } else {
      panelsByPage.set(panelRow.pageId, [panelRow]);
    }
  }

  return {
    chapter: {
      id: chapterRow.id,
      volumeId: chapterRow.volumeId,
      title: chapterRow.title,
      chapterNumber: chapterRow.chapterNumber,
      status: chapterRow.status,
      pageCount: chapterRow.pageCount,
      errorMessage: chapterRow.errorMessage,
      workflowInstanceId: chapterRow.workflowInstanceId,
    },
    readingDirection: volumeRow.readingDirection,
    characters: characters.map((charRow) => ({
      id: charRow.id,
      name: charRow.name,
      description: charRow.description,
      voiceId: charRow.voiceId,
    })),
    pages: pages.map((pageRow) => {
      const pagePanels = panelsByPage.get(pageRow.id) ?? [];
      return {
        id: pageRow.id,
        pageNumber: pageRow.pageNumber,
        status: pageRow.status,
        errorMessage: pageRow.errorMessage,
        width: pageRow.width,
        height: pageRow.height,
        panels: pagePanels.map((panelRow) => {
          const panelBubbles = bubblesByPanel.get(panelRow.id) ?? [];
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
            })),
          };
        }),
      };
    }),
  };
}

export async function getChapterParseContext(
  db: Database,
  params: {
    chapterId: string;
    userId: string;
    pageIds?: string[];
    repo?: AnalysisRepository;
  },
) {
  const repo = resolveRepo(db, params.repo);

  const chapterRow = await repo.findChapter(params.chapterId, params.userId);
  if (!chapterRow) {
    throw new ORPCError("NOT_FOUND", { message: "Chapter not found" });
  }

  const volumeRow = await repo.findVolume(chapterRow.volumeId, params.userId);
  if (!volumeRow) {
    throw new ORPCError("NOT_FOUND", { message: "Volume not found" });
  }

  const [allPages, existingCharacters] = await Promise.all([
    repo.listChapterPages(chapterRow.id, params.userId),
    repo.listVolumeCharacters(chapterRow.volumeId, params.userId),
  ]);

  const targetPageIdSet = params.pageIds ? new Set(params.pageIds) : null;
  const pagesToParse = allPages.filter((p) => {
    if (targetPageIdSet) {
      return targetPageIdSet.has(p.id) && p.status !== "pending";
    }
    return p.status === "uploaded" || p.status === "failed";
  });

  return {
    chapterId: chapterRow.id,
    volumeId: chapterRow.volumeId,
    readingDirection: volumeRow.readingDirection,
    knownCharacters: existingCharacters.map((c) => c.name),
    pages: pagesToParse.map((p) => ({
      id: p.id,
      pageNumber: p.pageNumber,
      r2Key: p.r2Key,
    })),
  };
}

export async function markChapterParsing(
  db: Database,
  params: { chapterId: string; userId: string; repo?: AnalysisRepository },
): Promise<void> {
  const repo = resolveRepo(db, params.repo);
  await repo.updateChapterStatus(params.chapterId, params.userId, {
    status: "parsing",
    errorMessage: null,
  });
}

export async function markPageParsing(
  db: Database,
  params: { pageId: string; userId: string; repo?: AnalysisRepository },
): Promise<void> {
  const repo = resolveRepo(db, params.repo);
  await repo.updatePageStatus(params.pageId, params.userId, {
    status: "parsing",
    errorMessage: null,
  });
}

export async function persistPageAnalysis(
  db: Database,
  params: {
    volumeId: string;
    pageId: string;
    userId: string;
    readingDirection: ReadingDirection;
    analysis: PageAnalysisResult;
    repo?: AnalysisRepository;
  },
): Promise<{ panelCount: number; bubbleCount: number; newCharacterNames: string[] }> {
  const repo = resolveRepo(db, params.repo);

  const pageRow = await repo.findPage(params.pageId, params.userId);
  if (!pageRow) {
    throw new ORPCError("NOT_FOUND", { message: "Page not found" });
  }

  const validated = pageAnalysisSchema.parse(params.analysis);
  const normalized = normalizePageAnalysisOrder(validated, params.readingDirection);

  const existingCharacters = await repo.listVolumeCharacters(params.volumeId, params.userId);
  const charactersByNormalizedName = new Map<string, { id: string; name: string }>();
  for (const existing of existingCharacters) {
    charactersByNormalizedName.set(existing.name.trim().toLowerCase(), {
      id: existing.id,
      name: existing.name,
    });
  }

  const newCharactersToInsert: Array<{
    id: string;
    volumeId: string;
    userId: string;
    name: string;
  }> = [];

  for (const panelItem of normalized.panels) {
    for (const bubbleItem of panelItem.bubbles) {
      if (bubbleItem.isNarration || !bubbleItem.speakerName) {
        continue;
      }
      const trimmedName = bubbleItem.speakerName.trim();
      if (!trimmedName) continue;
      const key = trimmedName.toLowerCase();
      if (!charactersByNormalizedName.has(key)) {
        const id = crypto.randomUUID();
        charactersByNormalizedName.set(key, { id, name: trimmedName });
        newCharactersToInsert.push({
          id,
          volumeId: params.volumeId,
          userId: params.userId,
          name: trimmedName,
        });
      }
    }
  }

  if (newCharactersToInsert.length > 0) {
    await repo.insertCharacters(newCharactersToInsert);
  }

  const panelRows: PanelRecord[] = [];
  const bubbleRows: SpeechBubbleRecord[] = [];

  normalized.panels.forEach((panelItem, panelIndex) => {
    const panelId = crypto.randomUUID();
    panelRows.push({
      id: panelId,
      pageId: params.pageId,
      userId: params.userId,
      orderIndex: panelIndex,
      boxX: panelItem.box.x,
      boxY: panelItem.box.y,
      boxW: panelItem.box.w,
      boxH: panelItem.box.h,
    });

    panelItem.bubbles.forEach((bubbleItem, bubbleIndex) => {
      const normalizedSpeaker =
        !bubbleItem.isNarration && bubbleItem.speakerName
          ? bubbleItem.speakerName.trim().toLowerCase()
          : null;
      const matchedCharacter = normalizedSpeaker
        ? charactersByNormalizedName.get(normalizedSpeaker)
        : undefined;

      bubbleRows.push({
        id: crypto.randomUUID(),
        panelId,
        pageId: params.pageId,
        userId: params.userId,
        characterId: matchedCharacter?.id ?? null,
        orderIndex: bubbleIndex,
        boxX: bubbleItem.box.x,
        boxY: bubbleItem.box.y,
        boxW: bubbleItem.box.w,
        boxH: bubbleItem.box.h,
        text: bubbleItem.text,
        speakerName: matchedCharacter?.name ?? bubbleItem.speakerName,
        emotion: bubbleItem.emotion,
        isNarration: bubbleItem.isNarration,
      });
    });
  });

  await repo.replacePagePanelsAndBubbles({
    pageId: params.pageId,
    userId: params.userId,
    panels: panelRows,
    bubbles: bubbleRows,
  });

  await repo.updatePageStatus(params.pageId, params.userId, {
    status: "parsed",
    errorMessage: null,
  });

  return {
    panelCount: panelRows.length,
    bubbleCount: bubbleRows.length,
    newCharacterNames: newCharactersToInsert.map((c) => c.name),
  };
}

export async function markPageParseFailed(
  db: Database,
  params: {
    pageId: string;
    userId: string;
    errorMessage: string;
    repo?: AnalysisRepository;
  },
): Promise<void> {
  const repo = resolveRepo(db, params.repo);
  await repo.updatePageStatus(params.pageId, params.userId, {
    status: "failed",
    errorMessage: truncateErrorMessage(params.errorMessage),
  });
}

export async function markChapterParseCompleted(
  db: Database,
  params: { chapterId: string; userId: string; repo?: AnalysisRepository },
): Promise<{ status: "parsed" | "failed"; parsedPageCount: number; failedPageCount: number }> {
  const repo = resolveRepo(db, params.repo);
  const pages = await repo.listChapterPages(params.chapterId, params.userId);
  const failedPageCount = pages.filter((p) => p.status === "failed").length;
  const parsedPageCount = pages.filter((p) => p.status === "parsed").length;

  if (failedPageCount > 0) {
    const errorMessage = `${failedPageCount} of ${pages.length} page${pages.length === 1 ? "" : "s"} failed to parse`;
    await repo.updateChapterStatus(params.chapterId, params.userId, {
      status: "failed",
      errorMessage,
    });
    return { status: "failed", parsedPageCount, failedPageCount };
  }

  await repo.updateChapterStatus(params.chapterId, params.userId, {
    status: "parsed",
    errorMessage: null,
  });
  return { status: "parsed", parsedPageCount, failedPageCount };
}

export async function markChapterParseFailed(
  db: Database,
  params: {
    chapterId: string;
    userId: string;
    errorMessage: string;
    repo?: AnalysisRepository;
  },
): Promise<void> {
  const repo = resolveRepo(db, params.repo);
  await repo.updateChapterStatus(params.chapterId, params.userId, {
    status: "failed",
    errorMessage: truncateErrorMessage(params.errorMessage),
  });
}
