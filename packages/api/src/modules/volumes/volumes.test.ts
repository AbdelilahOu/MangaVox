import { ORPCError } from "@orpc/server";
import { describe, expect, it } from "vite-plus/test";

import { createOwnershipTestClients, createTestDb } from "../../test-helpers";
import type { MediaObject, MediaPutOptions, MediaStoragePort } from "./volumes.ports";
import { createVolumesRouter } from "./volumes.router";
import {
  MAX_PAGE_IMAGE_BYTES,
  WEBP_CONTENT_TYPE,
  buildPageR2Key,
  createVolumeInputSchema,
  parseOptionalPositiveIntHeader,
  validateWebpUpload,
} from "./volumes.schemas";
import {
  type ChapterRecord,
  type PageRecord,
  type VolumeRecord,
  type VolumesRepository,
  getPageMedia,
  uploadPageMedia,
} from "./volumes.service";

function makeValidWebpBytes(payloadLength = 32): Uint8Array {
  const bytes = new Uint8Array(Math.max(12, payloadLength));
  // "RIFF"
  bytes[0] = 0x52;
  bytes[1] = 0x49;
  bytes[2] = 0x46;
  bytes[3] = 0x46;
  // file size placeholder
  bytes[4] = 0x20;
  bytes[5] = 0x00;
  bytes[6] = 0x00;
  bytes[7] = 0x00;
  // "WEBP"
  bytes[8] = 0x57;
  bytes[9] = 0x45;
  bytes[10] = 0x42;
  bytes[11] = 0x50;
  return bytes;
}

function createInMemoryMediaStorage() {
  const store = new Map<
    string,
    { data: Uint8Array; contentType: string; customMetadata?: Record<string, string> }
  >();

  const port: MediaStoragePort = {
    async put(key: string, data: ArrayBuffer | Uint8Array, options: MediaPutOptions) {
      const bytes = data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array(data);
      store.set(key, {
        data: bytes,
        contentType: options.contentType,
        customMetadata: options.customMetadata,
      });
    },

    async get(key: string): Promise<MediaObject | null> {
      const entry = store.get(key);
      if (!entry) {
        return null;
      }
      return {
        body: new Uint8Array(entry.data),
        contentType: entry.contentType,
        size: entry.data.byteLength,
        etag: `"etag-${key}"`,
      };
    },

    async delete(key: string) {
      store.delete(key);
    },

    async deleteMany(keys: readonly string[]) {
      for (const key of keys) {
        store.delete(key);
      }
    },

    async deletePrefix(prefix: string) {
      for (const key of store.keys()) {
        if (key.startsWith(prefix)) {
          store.delete(key);
        }
      }
    },
  };

  return { store, port };
}

function createInMemoryVolumesRepo(): VolumesRepository {
  const volumes = new Map<string, VolumeRecord>();
  const chapters = new Map<string, ChapterRecord>();
  const pages = new Map<string, PageRecord>();
  let clock = 1_770_000_000_000;

  const nextDate = () => new Date((clock += 1000));

  return {
    async insertVolume(values) {
      const now = nextDate();
      const record: VolumeRecord = {
        id: values.id,
        userId: values.userId,
        title: values.title,
        readingDirection: values.readingDirection,
        coverPageId: null,
        createdAt: now,
        updatedAt: now,
      };
      volumes.set(record.id, record);
      return record;
    },

    async listVolumesByUser(userId) {
      return [...volumes.values()]
        .filter((v) => v.userId === userId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    },

    async listChaptersByUser(userId) {
      return [...chapters.values()]
        .filter((c) => c.userId === userId)
        .sort((a, b) => a.chapterNumber - b.chapterNumber);
    },

    async findVolumeById(volumeId, userId) {
      const found = volumes.get(volumeId);
      if (!found || found.userId !== userId) {
        return null;
      }
      return found;
    },

    async listChaptersByVolume(volumeId, userId) {
      return [...chapters.values()]
        .filter((c) => c.volumeId === volumeId && c.userId === userId)
        .sort((a, b) => a.chapterNumber - b.chapterNumber);
    },

    async listPageKeysByVolume(volumeId, userId) {
      const chapterIds = new Set(
        [...chapters.values()]
          .filter((c) => c.volumeId === volumeId && c.userId === userId)
          .map((c) => c.id),
      );
      return [...pages.values()]
        .filter((p) => chapterIds.has(p.chapterId) && p.userId === userId)
        .map((p) => p.r2Key);
    },

    async deleteVolumeById(volumeId, userId) {
      const found = volumes.get(volumeId);
      if (!found || found.userId !== userId) {
        return false;
      }
      volumes.delete(volumeId);
      for (const ch of chapters.values()) {
        if (ch.volumeId === volumeId) {
          chapters.delete(ch.id);
          for (const p of pages.values()) {
            if (p.chapterId === ch.id) {
              pages.delete(p.id);
            }
          }
        }
      }
      return true;
    },

    async findChapterByNumber(volumeId, chapterNumber, userId) {
      return (
        [...chapters.values()].find(
          (c) =>
            c.volumeId === volumeId && c.chapterNumber === chapterNumber && c.userId === userId,
        ) ?? null
      );
    },

    async insertChapter(values) {
      const now = nextDate();
      const record: ChapterRecord = {
        id: values.id,
        volumeId: values.volumeId,
        userId: values.userId,
        title: values.title,
        chapterNumber: values.chapterNumber,
        status: "uploading",
        pageCount: 0,
        errorMessage: null,
        workflowInstanceId: null,
        audioStatus: "idle",
        audioWorkflowInstanceId: null,
        audioErrorMessage: null,
        createdAt: now,
        updatedAt: now,
      };
      chapters.set(record.id, record);
      return record;
    },

    async findChapterById(chapterId, userId) {
      const found = chapters.get(chapterId);
      if (!found || found.userId !== userId) {
        return null;
      }
      return found;
    },

    async listPagesByChapter(chapterId, userId) {
      return [...pages.values()]
        .filter((p) => p.chapterId === chapterId && p.userId === userId)
        .sort((a, b) => a.pageNumber - b.pageNumber);
    },

    async deleteChapterById(chapterId, userId) {
      const found = chapters.get(chapterId);
      if (!found || found.userId !== userId) {
        return false;
      }
      chapters.delete(chapterId);
      for (const p of pages.values()) {
        if (p.chapterId === chapterId) {
          pages.delete(p.id);
        }
      }
      return true;
    },

    async insertPages(rows) {
      const created: PageRecord[] = [];
      for (const row of rows) {
        const record: PageRecord = {
          id: row.id,
          chapterId: row.chapterId,
          userId: row.userId,
          pageNumber: row.pageNumber,
          r2Key: row.r2Key,
          width: null,
          height: null,
          byteSize: null,
          status: "pending",
          errorMessage: null,
          createdAt: nextDate(),
        };
        pages.set(record.id, record);
        created.push(record);
      }
      return created.sort((a, b) => a.pageNumber - b.pageNumber);
    },

    async updateChapter(chapterId, userId, patch) {
      const found = chapters.get(chapterId);
      if (!found || found.userId !== userId) {
        return null;
      }
      const updated: ChapterRecord = {
        ...found,
        ...patch,
        updatedAt: nextDate(),
      };
      chapters.set(chapterId, updated);
      return updated;
    },

    async findPageById(pageId, userId) {
      const found = pages.get(pageId);
      if (!found || found.userId !== userId) {
        return null;
      }
      return found;
    },

    async updatePage(pageId, userId, patch) {
      const found = pages.get(pageId);
      if (!found || found.userId !== userId) {
        return null;
      }
      const updated: PageRecord = {
        ...found,
        ...patch,
      };
      pages.set(pageId, updated);
      return updated;
    },

    async setVolumeCoverIfEmpty(volumeId, userId, coverPageId) {
      const found = volumes.get(volumeId);
      if (found && found.userId === userId && found.coverPageId === null) {
        volumes.set(volumeId, { ...found, coverPageId, updatedAt: nextDate() });
      }
    },
  };
}

describe("volumes schemas & WebP validation", () => {
  it("builds user-scoped R2 page keys", () => {
    expect(
      buildPageR2Key({
        userId: "test-user-1",
        volumeId: "vol-1",
        chapterId: "chap-1",
        pageNumber: 3,
      }),
    ).toBe("users/test-user-1/volumes/vol-1/chapters/chap-1/pages/3.webp");
  });

  it("rejects unknown fields on strict schemas", () => {
    const result = createVolumeInputSchema.safeParse({
      title: "My Manga",
      extraField: "not-allowed",
    });
    expect(result.success).toBe(false);
  });

  it("accepts valid WebP MIME and RIFF....WEBP magic bytes", () => {
    const bytes = makeValidWebpBytes(64);
    expect(validateWebpUpload({ contentType: "image/webp; charset=binary", bytes })).toEqual({
      ok: true,
      byteSize: 64,
    });
  });

  it("rejects non-WebP MIME types with UNSUPPORTED_MEDIA_TYPE", () => {
    const bytes = makeValidWebpBytes(32);
    expect(validateWebpUpload({ contentType: "image/png", bytes })).toMatchObject({
      ok: false,
      code: "UNSUPPORTED_MEDIA_TYPE",
    });
    expect(validateWebpUpload({ contentType: null, bytes })).toMatchObject({
      ok: false,
      code: "UNSUPPORTED_MEDIA_TYPE",
    });
  });

  it("rejects spoofed or truncated WebP magic bytes and empty payloads with BAD_REQUEST", () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    expect(validateWebpUpload({ contentType: WEBP_CONTENT_TYPE, bytes: pngBytes })).toMatchObject({
      ok: false,
      code: "BAD_REQUEST",
    });

    expect(
      validateWebpUpload({ contentType: WEBP_CONTENT_TYPE, bytes: new Uint8Array(0) }),
    ).toMatchObject({ ok: false, code: "BAD_REQUEST" });

    expect(
      validateWebpUpload({ contentType: WEBP_CONTENT_TYPE, bytes: new Uint8Array(8) }),
    ).toMatchObject({ ok: false, code: "BAD_REQUEST" });
  });

  it("rejects payloads exceeding the maximum byte cap with PAYLOAD_TOO_LARGE", () => {
    const bytes = makeValidWebpBytes(256);
    expect(
      validateWebpUpload({ contentType: WEBP_CONTENT_TYPE, bytes, maxBytes: 128 }),
    ).toMatchObject({ ok: false, code: "PAYLOAD_TOO_LARGE" });

    expect(MAX_PAGE_IMAGE_BYTES).toBe(10 * 1024 * 1024);
  });

  it("parses optional positive integer headers safely", () => {
    expect(parseOptionalPositiveIntHeader("1200")).toBe(1200);
    expect(parseOptionalPositiveIntHeader(" 800 ")).toBe(800);
    expect(parseOptionalPositiveIntHeader("0")).toBeUndefined();
    expect(parseOptionalPositiveIntHeader("-10")).toBeUndefined();
    expect(parseOptionalPositiveIntHeader("12.5")).toBeUndefined();
    expect(parseOptionalPositiveIntHeader("abc")).toBeUndefined();
    expect(parseOptionalPositiveIntHeader(null)).toBeUndefined();
  });
});

describe("volumes oRPC router & ownership isolation", () => {
  it("rejects anonymous callers with UNAUTHORIZED on every procedure", async () => {
    const repo = createInMemoryVolumesRepo();
    const { port: mediaStorage } = createInMemoryMediaStorage();
    const router = createVolumesRouter({ createRepo: () => repo, mediaStorage });
    const { anonymous } = createOwnershipTestClients(router);

    const expectUnauthorized = (promise: Promise<unknown>) =>
      expect(promise).rejects.toSatisfy(
        (err: unknown) => err instanceof ORPCError && err.code === "UNAUTHORIZED",
      );

    await expectUnauthorized(anonymous.createVolume({ title: "Secret" }));
    await expectUnauthorized(anonymous.listVolumes());
    await expectUnauthorized(anonymous.getVolume({ volumeId: "vol-1" }));
    await expectUnauthorized(anonymous.deleteVolume({ volumeId: "vol-1" }));
    await expectUnauthorized(
      anonymous.createChapter({ volumeId: "vol-1", title: "Ch 1", chapterNumber: 1 }),
    );
    await expectUnauthorized(anonymous.getChapter({ chapterId: "ch-1" }));
    await expectUnauthorized(anonymous.deleteChapter({ chapterId: "ch-1" }));
    await expectUnauthorized(anonymous.registerPages({ chapterId: "ch-1", pageCount: 2 }));
    await expectUnauthorized(anonymous.markPageUploaded({ pageId: "p-1", byteSize: 100 }));
    await expectUnauthorized(anonymous.completeUpload({ chapterId: "ch-1" }));
  });

  it("supports the full volume -> chapter -> pages -> completeUpload lifecycle for the owner and isolates a second user", async () => {
    const repo = createInMemoryVolumesRepo();
    const { port: mediaStorage } = createInMemoryMediaStorage();
    const router = createVolumesRouter({ createRepo: () => repo, mediaStorage });
    const { owner, otherUser, ownerSession } = createOwnershipTestClients(router);

    const createdVolume = await owner.createVolume({
      title: "Private Manga Vol 1",
      readingDirection: "rtl",
    });
    expect(createdVolume.userId).toBe(ownerSession.user.id);
    expect(createdVolume.title).toBe("Private Manga Vol 1");

    const createdChapter = await owner.createChapter({
      volumeId: createdVolume.id,
      title: "Chapter 1",
      chapterNumber: 1,
    });
    expect(createdChapter.status).toBe("uploading");

    // Duplicate chapter number is rejected with CONFLICT
    await expect(
      owner.createChapter({
        volumeId: createdVolume.id,
        title: "Duplicate Chapter 1",
        chapterNumber: 1,
      }),
    ).rejects.toSatisfy((err: unknown) => err instanceof ORPCError && err.code === "CONFLICT");

    const registered = await owner.registerPages({
      chapterId: createdChapter.id,
      pageCount: 2,
    });
    expect(registered.pageCount).toBe(2);
    expect(registered.pages[0]?.r2Key).toBe(
      `users/${ownerSession.user.id}/volumes/${createdVolume.id}/chapters/${createdChapter.id}/pages/1.webp`,
    );
    expect(registered.pages[0]?.uploadUrl).toBe(`/api/media/pages/${registered.pages[0]?.id}`);

    // Re-registering pages for the same chapter fails with CONFLICT
    await expect(
      owner.registerPages({ chapterId: createdChapter.id, pageCount: 2 }),
    ).rejects.toSatisfy((err: unknown) => err instanceof ORPCError && err.code === "CONFLICT");

    // Cannot finalize while pages are still pending
    await expect(owner.completeUpload({ chapterId: createdChapter.id })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "BAD_REQUEST",
    );

    // Second user cannot read or mutate owner's volume, chapter, or pages
    expect(await otherUser.listVolumes()).toEqual([]);

    const expectNotFound = (promise: Promise<unknown>) =>
      expect(promise).rejects.toSatisfy(
        (err: unknown) => err instanceof ORPCError && err.code === "NOT_FOUND",
      );

    await expectNotFound(otherUser.getVolume({ volumeId: createdVolume.id }));
    await expectNotFound(otherUser.deleteVolume({ volumeId: createdVolume.id }));
    await expectNotFound(
      otherUser.createChapter({
        volumeId: createdVolume.id,
        title: "Hijack",
        chapterNumber: 2,
      }),
    );
    await expectNotFound(otherUser.getChapter({ chapterId: createdChapter.id }));
    await expectNotFound(otherUser.deleteChapter({ chapterId: createdChapter.id }));
    await expectNotFound(otherUser.registerPages({ chapterId: createdChapter.id, pageCount: 1 }));
    await expectNotFound(
      otherUser.markPageUploaded({
        pageId: registered.pages[0]!.id,
        byteSize: 512,
      }),
    );
    await expectNotFound(otherUser.completeUpload({ chapterId: createdChapter.id }));

    // Owner marks both pages uploaded and completes upload
    await owner.markPageUploaded({
      pageId: registered.pages[0]!.id,
      byteSize: 1024,
      width: 800,
      height: 1200,
    });
    await owner.markPageUploaded({
      pageId: registered.pages[1]!.id,
      byteSize: 2048,
      width: 800,
      height: 1200,
    });

    const completed = await owner.completeUpload({ chapterId: createdChapter.id });
    expect(completed.status).toBe("queued");

    const fetchedVolume = await owner.getVolume({ volumeId: createdVolume.id });
    expect(fetchedVolume.coverPageId).toBe(registered.pages[0]!.id);
    expect(fetchedVolume.chapterCount).toBe(1);

    const fetchedChapter = await owner.getChapter({ chapterId: createdChapter.id });
    expect(fetchedChapter.pages).toHaveLength(2);
    expect(fetchedChapter.pages[0]?.mediaUrl).toBe(`/api/media/pages/${registered.pages[0]!.id}`);

    const listed = await owner.listVolumes();
    expect(listed).toHaveLength(1);
    expect(listed[0]?.chapters).toHaveLength(1);
  });
});

describe("media upload, streaming & R2 cleanup", () => {
  it("uploads and streams WebP page media for owner while blocking second user and cleaning up R2 on delete", async () => {
    const repo = createInMemoryVolumesRepo();
    const { store, port: mediaStorage } = createInMemoryMediaStorage();
    const db = createTestDb();
    const router = createVolumesRouter({ createRepo: () => repo, mediaStorage });
    const { owner, ownerSession, otherUserSession } = createOwnershipTestClients(router);

    const vol = await owner.createVolume({ title: "R2 Cleanup Test" });
    const ch1 = await owner.createChapter({
      volumeId: vol.id,
      title: "Chapter 1",
      chapterNumber: 1,
    });
    const ch2 = await owner.createChapter({
      volumeId: vol.id,
      title: "Chapter 2",
      chapterNumber: 2,
    });

    const ch1Pages = await owner.registerPages({ chapterId: ch1.id, pageCount: 2 });
    const ch2Pages = await owner.registerPages({ chapterId: ch2.id, pageCount: 1 });

    const webpBytes = makeValidWebpBytes(128);

    // Rejects invalid WebP before touching R2
    await expect(
      uploadPageMedia(
        { db, userId: ownerSession.user.id, mediaStorage, repo },
        {
          pageId: ch1Pages.pages[0]!.id,
          contentType: "image/jpeg",
          bytes: webpBytes,
        },
      ),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "UNSUPPORTED_MEDIA_TYPE",
    );
    expect(store.size).toBe(0);

    // Second user cannot upload to owner's page
    await expect(
      uploadPageMedia(
        { db, userId: otherUserSession.user.id, mediaStorage, repo },
        {
          pageId: ch1Pages.pages[0]!.id,
          contentType: WEBP_CONTENT_TYPE,
          bytes: webpBytes,
        },
      ),
    ).rejects.toSatisfy((err: unknown) => err instanceof ORPCError && err.code === "NOT_FOUND");
    expect(store.size).toBe(0);

    // Owner uploads all 3 pages
    for (const slot of [...ch1Pages.pages, ...ch2Pages.pages]) {
      const updated = await uploadPageMedia(
        { db, userId: ownerSession.user.id, mediaStorage, repo },
        {
          pageId: slot.id,
          contentType: WEBP_CONTENT_TYPE,
          bytes: webpBytes,
          width: 900,
          height: 1400,
        },
      );
      expect(updated.status).toBe("uploaded");
      expect(updated.byteSize).toBe(128);
      expect(updated.width).toBe(900);
      expect(updated.height).toBe(1400);
    }

    expect(store.size).toBe(3);

    // Owner can stream their own page
    const media = await getPageMedia(
      { db, userId: ownerSession.user.id, mediaStorage, repo },
      { pageId: ch1Pages.pages[0]!.id },
    );
    expect(media.object.contentType).toBe(WEBP_CONTENT_TYPE);
    expect(media.object.size).toBe(128);

    // Second user cannot stream owner's page
    await expect(
      getPageMedia(
        { db, userId: otherUserSession.user.id, mediaStorage, repo },
        { pageId: ch1Pages.pages[0]!.id },
      ),
    ).rejects.toSatisfy((err: unknown) => err instanceof ORPCError && err.code === "NOT_FOUND");

    // Deleting chapter 1 removes its 2 R2 objects, leaving chapter 2's 1 object intact
    const chDelete = await owner.deleteChapter({ chapterId: ch1.id });
    expect(chDelete).toEqual({
      deleted: true,
      chapterId: ch1.id,
      deletedObjectCount: 2,
    });
    expect(store.size).toBe(1);
    expect(store.has(ch2Pages.pages[0]!.r2Key)).toBe(true);

    // Deleting the volume removes remaining R2 objects across remaining chapters
    const volDelete = await owner.deleteVolume({ volumeId: vol.id });
    expect(volDelete).toEqual({
      deleted: true,
      volumeId: vol.id,
      deletedObjectCount: 1,
    });
    expect(store.size).toBe(0);
  });
});
