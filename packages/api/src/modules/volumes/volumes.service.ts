import type { Database } from "@MangaVox/db";
import { chapter, page, type ReadingDirection, volume } from "@MangaVox/db/schema/manga";
import { ORPCError } from "@orpc/server";
import { and, asc, desc, eq, isNull } from "drizzle-orm";

import type { MediaObject, MediaStoragePort } from "./volumes.ports";
import {
  WEBP_CONTENT_TYPE,
  buildPageMediaPath,
  buildPageR2Key,
  type CompleteUploadInput,
  type CreateChapterInput,
  type CreateVolumeInput,
  type DeleteChapterInput,
  type DeleteVolumeInput,
  type GetChapterInput,
  type GetVolumeInput,
  type MarkPageUploadedInput,
  type RegisterPagesInput,
  validateWebpUpload,
} from "./volumes.schemas";

export type VolumeRecord = typeof volume.$inferSelect;
export type ChapterRecord = typeof chapter.$inferSelect;
export type PageRecord = typeof page.$inferSelect;

export type VolumeWithChapters = VolumeRecord & {
  chapterCount: number;
  chapters: ChapterRecord[];
};

export type ChapterWithPages = ChapterRecord & {
  pages: Array<PageRecord & { mediaUrl: string }>;
};

export type RegisteredPageSlot = PageRecord & {
  uploadUrl: string;
};

export interface VolumesRepository {
  insertVolume(values: {
    id: string;
    userId: string;
    title: string;
    readingDirection: ReadingDirection;
  }): Promise<VolumeRecord>;
  listVolumesByUser(userId: string): Promise<VolumeRecord[]>;
  listChaptersByUser(userId: string): Promise<ChapterRecord[]>;
  findVolumeById(volumeId: string, userId: string): Promise<VolumeRecord | null>;
  listChaptersByVolume(volumeId: string, userId: string): Promise<ChapterRecord[]>;
  listPageKeysByVolume(volumeId: string, userId: string): Promise<string[]>;
  deleteVolumeById(volumeId: string, userId: string): Promise<boolean>;
  findChapterByNumber(
    volumeId: string,
    chapterNumber: number,
    userId: string,
  ): Promise<ChapterRecord | null>;
  insertChapter(values: {
    id: string;
    volumeId: string;
    userId: string;
    title: string;
    chapterNumber: number;
  }): Promise<ChapterRecord>;
  findChapterById(chapterId: string, userId: string): Promise<ChapterRecord | null>;
  listPagesByChapter(chapterId: string, userId: string): Promise<PageRecord[]>;
  deleteChapterById(chapterId: string, userId: string): Promise<boolean>;
  insertPages(
    rows: Array<{
      id: string;
      chapterId: string;
      userId: string;
      pageNumber: number;
      r2Key: string;
    }>,
  ): Promise<PageRecord[]>;
  updateChapter(
    chapterId: string,
    userId: string,
    patch: Partial<Pick<ChapterRecord, "status" | "pageCount" | "errorMessage">>,
  ): Promise<ChapterRecord | null>;
  findPageById(pageId: string, userId: string): Promise<PageRecord | null>;
  updatePage(
    pageId: string,
    userId: string,
    patch: Partial<Pick<PageRecord, "status" | "byteSize" | "width" | "height" | "errorMessage">>,
  ): Promise<PageRecord | null>;
  setVolumeCoverIfEmpty(volumeId: string, userId: string, coverPageId: string): Promise<void>;
}

// Cloudflare D1 caps bound parameters per SQL statement at 100.
// Each page insert binds 6 values, so 10 rows per chunk stays safely below the cap.
const PAGE_INSERT_CHUNK_SIZE = 10;

export function createDrizzleVolumesRepository(db: Database): VolumesRepository {
  return {
    async insertVolume(values) {
      const [created] = await db
        .insert(volume)
        .values({
          id: values.id,
          userId: values.userId,
          title: values.title,
          readingDirection: values.readingDirection,
        })
        .returning();
      if (!created) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "Failed to create volume.",
        });
      }
      return created;
    },

    async listVolumesByUser(userId) {
      return db
        .select()
        .from(volume)
        .where(eq(volume.userId, userId))
        .orderBy(desc(volume.createdAt));
    },

    async listChaptersByUser(userId) {
      return db
        .select()
        .from(chapter)
        .where(eq(chapter.userId, userId))
        .orderBy(asc(chapter.chapterNumber));
    },

    async findVolumeById(volumeId, userId) {
      const [found] = await db
        .select()
        .from(volume)
        .where(and(eq(volume.id, volumeId), eq(volume.userId, userId)))
        .limit(1);
      return found ?? null;
    },

    async listChaptersByVolume(volumeId, userId) {
      return db
        .select()
        .from(chapter)
        .where(and(eq(chapter.volumeId, volumeId), eq(chapter.userId, userId)))
        .orderBy(asc(chapter.chapterNumber));
    },

    async listPageKeysByVolume(volumeId, userId) {
      const rows = await db
        .select({ r2Key: page.r2Key })
        .from(page)
        .innerJoin(chapter, eq(page.chapterId, chapter.id))
        .where(
          and(eq(chapter.volumeId, volumeId), eq(chapter.userId, userId), eq(page.userId, userId)),
        );
      return rows.map((row) => row.r2Key);
    },

    async deleteVolumeById(volumeId, userId) {
      const deleted = await db
        .delete(volume)
        .where(and(eq(volume.id, volumeId), eq(volume.userId, userId)))
        .returning({ id: volume.id });
      return deleted.length > 0;
    },

    async findChapterByNumber(volumeId, chapterNumber, userId) {
      const [found] = await db
        .select()
        .from(chapter)
        .where(
          and(
            eq(chapter.volumeId, volumeId),
            eq(chapter.chapterNumber, chapterNumber),
            eq(chapter.userId, userId),
          ),
        )
        .limit(1);
      return found ?? null;
    },

    async insertChapter(values) {
      const [created] = await db
        .insert(chapter)
        .values({
          id: values.id,
          volumeId: values.volumeId,
          userId: values.userId,
          title: values.title,
          chapterNumber: values.chapterNumber,
          status: "uploading",
          pageCount: 0,
        })
        .returning();
      if (!created) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "Failed to create chapter.",
        });
      }
      return created;
    },

    async findChapterById(chapterId, userId) {
      const [found] = await db
        .select()
        .from(chapter)
        .where(and(eq(chapter.id, chapterId), eq(chapter.userId, userId)))
        .limit(1);
      return found ?? null;
    },

    async listPagesByChapter(chapterId, userId) {
      return db
        .select()
        .from(page)
        .where(and(eq(page.chapterId, chapterId), eq(page.userId, userId)))
        .orderBy(asc(page.pageNumber));
    },

    async deleteChapterById(chapterId, userId) {
      const deleted = await db
        .delete(chapter)
        .where(and(eq(chapter.id, chapterId), eq(chapter.userId, userId)))
        .returning({ id: chapter.id });
      return deleted.length > 0;
    },

    async insertPages(rows) {
      const inserted: PageRecord[] = [];
      for (let i = 0; i < rows.length; i += PAGE_INSERT_CHUNK_SIZE) {
        const chunk = rows.slice(i, i + PAGE_INSERT_CHUNK_SIZE);
        const batch = await db
          .insert(page)
          .values(
            chunk.map((row) => ({
              id: row.id,
              chapterId: row.chapterId,
              userId: row.userId,
              pageNumber: row.pageNumber,
              r2Key: row.r2Key,
              status: "pending" as const,
            })),
          )
          .returning();
        inserted.push(...batch);
      }
      return inserted.sort((a, b) => a.pageNumber - b.pageNumber);
    },

    async updateChapter(chapterId, userId, patch) {
      const [updated] = await db
        .update(chapter)
        .set(patch)
        .where(and(eq(chapter.id, chapterId), eq(chapter.userId, userId)))
        .returning();
      return updated ?? null;
    },

    async findPageById(pageId, userId) {
      const [found] = await db
        .select()
        .from(page)
        .where(and(eq(page.id, pageId), eq(page.userId, userId)))
        .limit(1);
      return found ?? null;
    },

    async updatePage(pageId, userId, patch) {
      const [updated] = await db
        .update(page)
        .set(patch)
        .where(and(eq(page.id, pageId), eq(page.userId, userId)))
        .returning();
      return updated ?? null;
    },

    async setVolumeCoverIfEmpty(volumeId, userId, coverPageId) {
      await db
        .update(volume)
        .set({ coverPageId })
        .where(and(eq(volume.id, volumeId), eq(volume.userId, userId), isNull(volume.coverPageId)));
    },
  };
}

export type VolumesServiceContext = {
  db: Database;
  userId: string;
  mediaStorage?: MediaStoragePort;
  repo?: VolumesRepository;
};

function resolveRepo(ctx: VolumesServiceContext): VolumesRepository {
  return ctx.repo ?? createDrizzleVolumesRepository(ctx.db);
}

function requireMediaStorage(ctx: VolumesServiceContext): MediaStoragePort {
  if (!ctx.mediaStorage) {
    throw new ORPCError("INTERNAL_SERVER_ERROR", {
      message: "Media storage is not configured.",
    });
  }
  return ctx.mediaStorage;
}

export async function createVolume(
  ctx: VolumesServiceContext,
  input: CreateVolumeInput,
): Promise<VolumeRecord> {
  const repo = resolveRepo(ctx);
  return repo.insertVolume({
    id: crypto.randomUUID(),
    userId: ctx.userId,
    title: input.title,
    readingDirection: input.readingDirection,
  });
}

export async function listVolumes(ctx: VolumesServiceContext): Promise<VolumeWithChapters[]> {
  const repo = resolveRepo(ctx);
  const [volumes, chapters] = await Promise.all([
    repo.listVolumesByUser(ctx.userId),
    repo.listChaptersByUser(ctx.userId),
  ]);

  const chaptersByVolume = new Map<string, ChapterRecord[]>();
  for (const ch of chapters) {
    const existing = chaptersByVolume.get(ch.volumeId);
    if (existing) {
      existing.push(ch);
    } else {
      chaptersByVolume.set(ch.volumeId, [ch]);
    }
  }

  return volumes.map((vol) => {
    const volChapters = chaptersByVolume.get(vol.id) ?? [];
    return {
      ...vol,
      chapterCount: volChapters.length,
      chapters: volChapters,
    };
  });
}

export async function getVolume(
  ctx: VolumesServiceContext,
  input: GetVolumeInput,
): Promise<VolumeWithChapters> {
  const repo = resolveRepo(ctx);
  const found = await repo.findVolumeById(input.volumeId, ctx.userId);
  if (!found) {
    throw new ORPCError("NOT_FOUND", { message: "Volume not found." });
  }

  const chapters = await repo.listChaptersByVolume(found.id, ctx.userId);
  return {
    ...found,
    chapterCount: chapters.length,
    chapters,
  };
}

export async function deleteVolume(
  ctx: VolumesServiceContext,
  input: DeleteVolumeInput,
): Promise<{ deleted: true; volumeId: string; deletedObjectCount: number }> {
  const repo = resolveRepo(ctx);
  const found = await repo.findVolumeById(input.volumeId, ctx.userId);
  if (!found) {
    throw new ORPCError("NOT_FOUND", { message: "Volume not found." });
  }

  const r2Keys = await repo.listPageKeysByVolume(found.id, ctx.userId);
  await repo.deleteVolumeById(found.id, ctx.userId);

  if (ctx.mediaStorage && r2Keys.length > 0) {
    await ctx.mediaStorage.deleteMany(r2Keys);
  }

  return {
    deleted: true,
    volumeId: found.id,
    deletedObjectCount: r2Keys.length,
  };
}

export async function createChapter(
  ctx: VolumesServiceContext,
  input: CreateChapterInput,
): Promise<ChapterRecord> {
  const repo = resolveRepo(ctx);
  const parentVolume = await repo.findVolumeById(input.volumeId, ctx.userId);
  if (!parentVolume) {
    throw new ORPCError("NOT_FOUND", { message: "Volume not found." });
  }

  const existing = await repo.findChapterByNumber(parentVolume.id, input.chapterNumber, ctx.userId);
  if (existing) {
    throw new ORPCError("CONFLICT", {
      message: "Chapter number already exists in this volume.",
    });
  }

  return repo.insertChapter({
    id: crypto.randomUUID(),
    volumeId: parentVolume.id,
    userId: ctx.userId,
    title: input.title,
    chapterNumber: input.chapterNumber,
  });
}

export async function getChapter(
  ctx: VolumesServiceContext,
  input: GetChapterInput,
): Promise<ChapterWithPages> {
  const repo = resolveRepo(ctx);
  const found = await repo.findChapterById(input.chapterId, ctx.userId);
  if (!found) {
    throw new ORPCError("NOT_FOUND", { message: "Chapter not found." });
  }

  const pages = await repo.listPagesByChapter(found.id, ctx.userId);
  return {
    ...found,
    pages: pages.map((p) => ({
      ...p,
      mediaUrl: buildPageMediaPath(p.id),
    })),
  };
}

export async function deleteChapter(
  ctx: VolumesServiceContext,
  input: DeleteChapterInput,
): Promise<{ deleted: true; chapterId: string; deletedObjectCount: number }> {
  const repo = resolveRepo(ctx);
  const found = await repo.findChapterById(input.chapterId, ctx.userId);
  if (!found) {
    throw new ORPCError("NOT_FOUND", { message: "Chapter not found." });
  }

  const pages = await repo.listPagesByChapter(found.id, ctx.userId);
  const r2Keys = pages.map((p) => p.r2Key);
  await repo.deleteChapterById(found.id, ctx.userId);

  if (ctx.mediaStorage && r2Keys.length > 0) {
    await ctx.mediaStorage.deleteMany(r2Keys);
  }

  return {
    deleted: true,
    chapterId: found.id,
    deletedObjectCount: r2Keys.length,
  };
}

export async function registerPages(
  ctx: VolumesServiceContext,
  input: RegisterPagesInput,
): Promise<{ chapterId: string; pageCount: number; pages: RegisteredPageSlot[] }> {
  const repo = resolveRepo(ctx);
  const foundChapter = await repo.findChapterById(input.chapterId, ctx.userId);
  if (!foundChapter) {
    throw new ORPCError("NOT_FOUND", { message: "Chapter not found." });
  }

  const existingPages = await repo.listPagesByChapter(foundChapter.id, ctx.userId);
  if (existingPages.length > 0) {
    throw new ORPCError("CONFLICT", {
      message: "Pages have already been registered for this chapter.",
    });
  }

  const rows = Array.from({ length: input.pageCount }, (_, idx) => {
    const pageNumber = idx + 1;
    return {
      id: crypto.randomUUID(),
      chapterId: foundChapter.id,
      userId: ctx.userId,
      pageNumber,
      r2Key: buildPageR2Key({
        userId: ctx.userId,
        volumeId: foundChapter.volumeId,
        chapterId: foundChapter.id,
        pageNumber,
      }),
    };
  });

  const created = await repo.insertPages(rows);
  await repo.updateChapter(foundChapter.id, ctx.userId, {
    pageCount: created.length,
    status: "uploading",
  });

  return {
    chapterId: foundChapter.id,
    pageCount: created.length,
    pages: created.map((p) => ({
      ...p,
      uploadUrl: buildPageMediaPath(p.id),
    })),
  };
}

export async function markPageUploaded(
  ctx: VolumesServiceContext,
  input: MarkPageUploadedInput,
): Promise<PageRecord> {
  const repo = resolveRepo(ctx);
  const found = await repo.findPageById(input.pageId, ctx.userId);
  if (!found) {
    throw new ORPCError("NOT_FOUND", { message: "Page not found." });
  }

  const updated = await repo.updatePage(found.id, ctx.userId, {
    status: "uploaded",
    byteSize: input.byteSize,
    width: input.width ?? null,
    height: input.height ?? null,
    errorMessage: null,
  });

  if (!updated) {
    throw new ORPCError("NOT_FOUND", { message: "Page not found." });
  }

  if (updated.pageNumber === 1) {
    const parentChapter = await repo.findChapterById(updated.chapterId, ctx.userId);
    if (parentChapter) {
      await repo.setVolumeCoverIfEmpty(parentChapter.volumeId, ctx.userId, updated.id);
    }
  }

  return updated;
}

export async function completeChapterUpload(
  ctx: VolumesServiceContext,
  input: CompleteUploadInput,
): Promise<ChapterRecord> {
  const repo = resolveRepo(ctx);
  const foundChapter = await repo.findChapterById(input.chapterId, ctx.userId);
  if (!foundChapter) {
    throw new ORPCError("NOT_FOUND", { message: "Chapter not found." });
  }

  const pages = await repo.listPagesByChapter(foundChapter.id, ctx.userId);
  if (pages.length === 0) {
    throw new ORPCError("BAD_REQUEST", {
      message: "No pages are registered for this chapter.",
    });
  }

  const incomplete = pages.filter((p) => p.status === "pending" || p.status === "failed");
  if (incomplete.length > 0) {
    throw new ORPCError("BAD_REQUEST", {
      message: `All pages must be uploaded before completing chapter upload (${incomplete.length} remaining).`,
    });
  }

  const updated = await repo.updateChapter(foundChapter.id, ctx.userId, {
    status: "queued",
    pageCount: pages.length,
    errorMessage: null,
  });

  if (!updated) {
    throw new ORPCError("NOT_FOUND", { message: "Chapter not found." });
  }

  return updated;
}

export type UploadPageMediaInput = {
  pageId: string;
  contentType: string | null | undefined;
  bytes: Uint8Array;
  width?: number;
  height?: number;
};

export async function uploadPageMedia(
  ctx: VolumesServiceContext,
  input: UploadPageMediaInput,
): Promise<PageRecord> {
  const storage = requireMediaStorage(ctx);
  const validation = validateWebpUpload({
    contentType: input.contentType,
    bytes: input.bytes,
  });

  if (!validation.ok) {
    throw new ORPCError(validation.code, { message: validation.message });
  }

  const repo = resolveRepo(ctx);
  const found = await repo.findPageById(input.pageId, ctx.userId);
  if (!found) {
    throw new ORPCError("NOT_FOUND", { message: "Page not found." });
  }

  await storage.put(found.r2Key, input.bytes, {
    contentType: WEBP_CONTENT_TYPE,
    customMetadata: {
      userId: ctx.userId,
      chapterId: found.chapterId,
      pageId: found.id,
    },
  });

  return markPageUploaded(ctx, {
    pageId: found.id,
    byteSize: validation.byteSize,
    width: input.width,
    height: input.height,
  });
}

export async function getPageMedia(
  ctx: VolumesServiceContext,
  input: { pageId: string },
): Promise<{ page: PageRecord; object: MediaObject }> {
  const storage = requireMediaStorage(ctx);
  const repo = resolveRepo(ctx);
  const found = await repo.findPageById(input.pageId, ctx.userId);
  if (!found) {
    throw new ORPCError("NOT_FOUND", { message: "Page not found." });
  }

  const object = await storage.get(found.r2Key);
  if (!object) {
    throw new ORPCError("NOT_FOUND", { message: "Page media not found." });
  }

  return { page: found, object };
}
