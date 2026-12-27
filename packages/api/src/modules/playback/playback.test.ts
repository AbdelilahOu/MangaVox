import { ORPCError } from "@orpc/server";
import { describe, expect, it } from "vite-plus/test";

import { createOwnershipTestClients } from "../../test-helpers";
import { createPlaybackRouter } from "./playback.router";
import {
  chapterPlaybackManifestSchema,
  getChapterPlaybackManifestInputSchema,
  updateVolumeReadingDirectionInputSchema,
} from "./playback.schemas";
import type {
  PlaybackAudioAssetRecord,
  PlaybackBubbleAudioRecord,
  PlaybackChapterRecord,
  PlaybackPageRecord,
  PlaybackPanelRecord,
  PlaybackRepository,
  PlaybackSpeechBubbleRecord,
  PlaybackVolumeRecord,
} from "./playback.service";

type InMemoryPlaybackStore = {
  volumes: PlaybackVolumeRecord[];
  chapters: PlaybackChapterRecord[];
  pages: PlaybackPageRecord[];
  panels: PlaybackPanelRecord[];
  bubbles: PlaybackSpeechBubbleRecord[];
  bubbleAudios: PlaybackBubbleAudioRecord[];
  audioAssets: PlaybackAudioAssetRecord[];
};

function createInMemoryPlaybackRepository(initial?: Partial<InMemoryPlaybackStore>): {
  store: InMemoryPlaybackStore;
  repo: PlaybackRepository;
} {
  const store: InMemoryPlaybackStore = {
    volumes: [...(initial?.volumes ?? [])],
    chapters: [...(initial?.chapters ?? [])],
    pages: [...(initial?.pages ?? [])],
    panels: [...(initial?.panels ?? [])],
    bubbles: [...(initial?.bubbles ?? [])],
    bubbleAudios: [...(initial?.bubbleAudios ?? [])],
    audioAssets: [...(initial?.audioAssets ?? [])],
  };

  const repo: PlaybackRepository = {
    async findChapter(chapterId, userId) {
      return store.chapters.find((c) => c.id === chapterId && c.userId === userId) ?? null;
    },
    async findVolume(volumeId, userId) {
      return store.volumes.find((v) => v.id === volumeId && v.userId === userId) ?? null;
    },
    async updateVolumeReadingDirection(volumeId, userId, readingDirection) {
      const target = store.volumes.find((v) => v.id === volumeId && v.userId === userId);
      if (!target) return null;
      target.readingDirection = readingDirection;
      return { ...target };
    },
    async listChapterPages(chapterId, userId) {
      return store.pages.filter((p) => p.chapterId === chapterId && p.userId === userId);
    },
    async listPanelsForPages(pageIds, userId) {
      const idSet = new Set(pageIds);
      return store.panels.filter((p) => idSet.has(p.pageId) && p.userId === userId);
    },
    async listBubblesForPages(pageIds, userId) {
      const idSet = new Set(pageIds);
      return store.bubbles.filter((b) => idSet.has(b.pageId) && b.userId === userId);
    },
    async listBubbleAudiosForChapter(chapterId, userId) {
      return store.bubbleAudios.filter((ba) => ba.chapterId === chapterId && ba.userId === userId);
    },
    async findAudioAssetsByIds(audioAssetIds, userId) {
      const idSet = new Set(audioAssetIds);
      return store.audioAssets.filter((a) => idSet.has(a.id) && a.userId === userId);
    },
  };

  return { store, repo };
}

function createSampleStore(): InMemoryPlaybackStore {
  const ownerId = "test-user-1";
  const otherUserId = "test-user-2";

  return {
    volumes: [
      {
        id: "vol-1",
        userId: ownerId,
        title: "Chronicles of Dusk",
        readingDirection: "rtl",
      },
      {
        id: "vol-other",
        userId: otherUserId,
        title: "Other Reader Volume",
        readingDirection: "ltr",
      },
    ],
    chapters: [
      {
        id: "ch-1",
        volumeId: "vol-1",
        userId: ownerId,
        title: "Chapter 1: Awakening",
        chapterNumber: 1,
        status: "parsed",
        audioStatus: "ready",
        pageCount: 2,
        errorMessage: null,
        audioErrorMessage: null,
      },
      {
        id: "ch-empty",
        volumeId: "vol-1",
        userId: ownerId,
        title: "Chapter 2: Empty",
        chapterNumber: 2,
        status: "uploading",
        audioStatus: "idle",
        pageCount: 0,
        errorMessage: null,
        audioErrorMessage: null,
      },
    ],
    // Intentionally unsorted to verify deterministic ordering in service
    pages: [
      {
        id: "page-2",
        chapterId: "ch-1",
        userId: ownerId,
        pageNumber: 2,
        width: 1200,
        height: 1800,
        status: "parsed",
        errorMessage: null,
      },
      {
        id: "page-1",
        chapterId: "ch-1",
        userId: ownerId,
        pageNumber: 1,
        width: 1200,
        height: 1800,
        status: "parsed",
        errorMessage: null,
      },
    ],
    panels: [
      {
        id: "panel-1-b",
        pageId: "page-1",
        userId: ownerId,
        orderIndex: 1,
        boxX: 0,
        boxY: 500,
        boxW: 1000,
        boxH: 500,
      },
      {
        id: "panel-1-a",
        pageId: "page-1",
        userId: ownerId,
        orderIndex: 0,
        boxX: 0,
        boxY: 0,
        boxW: 1000,
        boxH: 480,
      },
      {
        id: "panel-2-a",
        pageId: "page-2",
        userId: ownerId,
        orderIndex: 0,
        boxX: 50,
        boxY: 50,
        boxW: 900,
        boxH: 900,
      },
    ],
    bubbles: [
      {
        id: "bubble-1-a-2",
        panelId: "panel-1-a",
        pageId: "page-1",
        userId: ownerId,
        characterId: "char-hana",
        orderIndex: 1,
        boxX: 120,
        boxY: 160,
        boxW: 200,
        boxH: 140,
        text: "Hold on, I hear something!",
        speakerName: "Hana",
        emotion: "tense",
        isNarration: false,
      },
      {
        id: "bubble-1-a-1",
        panelId: "panel-1-a",
        pageId: "page-1",
        userId: ownerId,
        characterId: null,
        orderIndex: 0,
        boxX: 640,
        boxY: 40,
        boxW: 260,
        boxH: 120,
        text: "The night fell quickly over the ridge.",
        speakerName: null,
        emotion: "calm",
        isNarration: true,
      },
      {
        id: "bubble-1-b-1",
        panelId: "panel-1-b",
        pageId: "page-1",
        userId: ownerId,
        characterId: "char-ren",
        orderIndex: 0,
        boxX: 400,
        boxY: 560,
        boxW: 240,
        boxH: 150,
        text: "Do not move.",
        speakerName: "Ren",
        emotion: "whisper",
        isNarration: false,
      },
      {
        id: "bubble-2-a-1",
        panelId: "panel-2-a",
        pageId: "page-2",
        userId: ownerId,
        characterId: "char-hana",
        orderIndex: 0,
        boxX: 200,
        boxY: 220,
        boxW: 300,
        boxH: 180,
        text: "Who is there?",
        speakerName: "Hana",
        emotion: "surprised",
        isNarration: false,
      },
    ],
    bubbleAudios: [
      {
        id: "ba-1",
        speechBubbleId: "bubble-1-a-1",
        chapterId: "ch-1",
        pageId: "page-1",
        userId: ownerId,
        audioAssetId: "asset-1",
        status: "ready",
        errorMessage: null,
      },
      {
        id: "ba-2",
        speechBubbleId: "bubble-1-a-2",
        chapterId: "ch-1",
        pageId: "page-1",
        userId: ownerId,
        audioAssetId: null,
        status: "failed",
        errorMessage: "ElevenLabs quota reached",
      },
      {
        id: "ba-3",
        speechBubbleId: "bubble-1-b-1",
        chapterId: "ch-1",
        pageId: "page-1",
        userId: ownerId,
        audioAssetId: null,
        status: "pending",
        errorMessage: null,
      },
      // Intentionally omit bubble-2-a-1 so it tests the "idle" fallback
    ],
    audioAssets: [
      {
        id: "asset-1",
        userId: ownerId,
        durationMs: 2450,
      },
      {
        id: "asset-other",
        userId: otherUserId,
        durationMs: 9999,
      },
    ],
  };
}

describe("playback schemas", () => {
  it("validates strict input schemas and rejects unknown fields", () => {
    expect(getChapterPlaybackManifestInputSchema.parse({ chapterId: " ch-1 " })).toEqual({
      chapterId: "ch-1",
    });
    expect(() =>
      getChapterPlaybackManifestInputSchema.parse({ chapterId: "ch-1", extra: true }),
    ).toThrow();
    expect(() => getChapterPlaybackManifestInputSchema.parse({ chapterId: "   " })).toThrow();

    expect(
      updateVolumeReadingDirectionInputSchema.parse({
        volumeId: "vol-1",
        readingDirection: "ltr",
      }),
    ).toEqual({
      volumeId: "vol-1",
      readingDirection: "ltr",
    });
    expect(() =>
      updateVolumeReadingDirectionInputSchema.parse({
        volumeId: "vol-1",
        readingDirection: "ttb",
      }),
    ).toThrow();
    expect(() =>
      updateVolumeReadingDirectionInputSchema.parse({
        volumeId: "vol-1",
        readingDirection: "rtl",
        extra: 1,
      }),
    ).toThrow();
  });
});

describe("playback router", () => {
  it("assembles an ordered chapter playback manifest with audio URLs and idle fallback", async () => {
    const { repo } = createInMemoryPlaybackRepository(createSampleStore());
    const router = createPlaybackRouter({ getRepo: () => repo });
    const { owner } = createOwnershipTestClients(router);

    const manifest = await owner.getChapterPlaybackManifest({ chapterId: "ch-1" });

    // Confirm output matches the strict manifest schema
    expect(chapterPlaybackManifestSchema.parse(manifest)).toEqual(manifest);

    expect(manifest.volume).toEqual({
      id: "vol-1",
      title: "Chronicles of Dusk",
      readingDirection: "rtl",
    });
    expect(manifest.chapter).toEqual({
      id: "ch-1",
      title: "Chapter 1: Awakening",
      chapterNumber: 1,
      status: "parsed",
      audioStatus: "ready",
      pageCount: 2,
      errorMessage: null,
      audioErrorMessage: null,
    });

    // Pages sorted ascending by pageNumber
    expect(manifest.pages.map((p) => p.id)).toEqual(["page-1", "page-2"]);
    expect(manifest.pages[0]?.imageUrl).toBe("/api/media/pages/page-1");
    expect(manifest.pages[1]?.imageUrl).toBe("/api/media/pages/page-2");

    // Panels sorted ascending by orderIndex within page 1
    const page1Panels = manifest.pages[0]?.panels ?? [];
    expect(page1Panels.map((p) => p.id)).toEqual(["panel-1-a", "panel-1-b"]);
    expect(page1Panels[0]?.box).toEqual({ x: 0, y: 0, w: 1000, h: 480 });

    // Bubbles sorted ascending by orderIndex within panel-1-a
    const panel1aBubbles = page1Panels[0]?.bubbles ?? [];
    expect(panel1aBubbles.map((b) => b.id)).toEqual(["bubble-1-a-1", "bubble-1-a-2"]);

    // Ready bubble has audioUrl, timingUrl, and durationMs
    expect(panel1aBubbles[0]).toEqual({
      id: "bubble-1-a-1",
      panelId: "panel-1-a",
      pageId: "page-1",
      orderIndex: 0,
      box: { x: 640, y: 40, w: 260, h: 120 },
      text: "The night fell quickly over the ridge.",
      speakerName: null,
      characterId: null,
      emotion: "calm",
      isNarration: true,
      audio: {
        status: "ready",
        audioAssetId: "asset-1",
        audioUrl: "/api/media/audio/asset-1",
        timingUrl: "/api/media/audio/asset-1/timing",
        durationMs: 2450,
        errorMessage: null,
      },
    });

    // Failed bubble preserves errorMessage and null media URLs
    expect(panel1aBubbles[1]?.audio).toEqual({
      status: "failed",
      audioAssetId: null,
      audioUrl: null,
      timingUrl: null,
      durationMs: null,
      errorMessage: "ElevenLabs quota reached",
    });

    // Pending bubble has pending status and null media URLs
    expect(page1Panels[1]?.bubbles[0]?.audio).toEqual({
      status: "pending",
      audioAssetId: null,
      audioUrl: null,
      timingUrl: null,
      durationMs: null,
      errorMessage: null,
    });

    // Bubble without a bubbleAudio row falls back to "idle"
    expect(manifest.pages[1]?.panels[0]?.bubbles[0]?.audio).toEqual({
      status: "idle",
      audioAssetId: null,
      audioUrl: null,
      timingUrl: null,
      durationMs: null,
      errorMessage: null,
    });
  });

  it("returns an empty pages array for a chapter with no pages", async () => {
    const { repo } = createInMemoryPlaybackRepository(createSampleStore());
    const router = createPlaybackRouter({ getRepo: () => repo });
    const { owner } = createOwnershipTestClients(router);

    const manifest = await owner.getChapterPlaybackManifest({ chapterId: "ch-empty" });
    expect(manifest.pages).toEqual([]);
    expect(manifest.chapter.audioStatus).toBe("idle");
  });

  it("updates volume reading direction and reflects it in subsequent manifests", async () => {
    const { repo } = createInMemoryPlaybackRepository(createSampleStore());
    const router = createPlaybackRouter({ getRepo: () => repo });
    const { owner } = createOwnershipTestClients(router);

    const updated = await owner.updateVolumeReadingDirection({
      volumeId: "vol-1",
      readingDirection: "ltr",
    });
    expect(updated).toEqual({
      id: "vol-1",
      title: "Chronicles of Dusk",
      readingDirection: "ltr",
    });

    const manifestAfter = await owner.getChapterPlaybackManifest({ chapterId: "ch-1" });
    expect(manifestAfter.volume.readingDirection).toBe("ltr");

    const toggledBack = await owner.updateVolumeReadingDirection({
      volumeId: "vol-1",
      readingDirection: "rtl",
    });
    expect(toggledBack.readingDirection).toBe("rtl");
  });

  it("rejects anonymous callers with UNAUTHORIZED", async () => {
    const { repo } = createInMemoryPlaybackRepository(createSampleStore());
    const router = createPlaybackRouter({ getRepo: () => repo });
    const { anonymous } = createOwnershipTestClients(router);

    await expect(anonymous.getChapterPlaybackManifest({ chapterId: "ch-1" })).rejects.toMatchObject(
      {
        code: "UNAUTHORIZED",
      } satisfies Partial<ORPCError<string, unknown>>,
    );

    await expect(
      anonymous.updateVolumeReadingDirection({ volumeId: "vol-1", readingDirection: "ltr" }),
    ).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    } satisfies Partial<ORPCError<string, unknown>>);
  });

  it("enforces cross-tenant isolation with NOT_FOUND for another authenticated user", async () => {
    const { store, repo } = createInMemoryPlaybackRepository(createSampleStore());
    const router = createPlaybackRouter({ getRepo: () => repo });
    const { otherUser } = createOwnershipTestClients(router);

    await expect(otherUser.getChapterPlaybackManifest({ chapterId: "ch-1" })).rejects.toMatchObject(
      {
        code: "NOT_FOUND",
      } satisfies Partial<ORPCError<string, unknown>>,
    );

    await expect(
      otherUser.updateVolumeReadingDirection({ volumeId: "vol-1", readingDirection: "ltr" }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    } satisfies Partial<ORPCError<string, unknown>>);

    // Verify owner's volume was not modified
    expect(store.volumes.find((v) => v.id === "vol-1")?.readingDirection).toBe("rtl");
  });

  it("throws NOT_FOUND when chapter or volume does not exist", async () => {
    const { repo } = createInMemoryPlaybackRepository(createSampleStore());
    const router = createPlaybackRouter({ getRepo: () => repo });
    const { owner } = createOwnershipTestClients(router);

    await expect(
      owner.getChapterPlaybackManifest({ chapterId: "ch-missing" }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    } satisfies Partial<ORPCError<string, unknown>>);

    await expect(
      owner.updateVolumeReadingDirection({ volumeId: "vol-missing", readingDirection: "ltr" }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    } satisfies Partial<ORPCError<string, unknown>>);
  });

  it("never exposes another user's audio asset even if referenced by a bubbleAudio row", async () => {
    const sample = createSampleStore();
    sample.bubbleAudios.push({
      id: "ba-cross-tenant",
      speechBubbleId: "bubble-2-a-1",
      chapterId: "ch-1",
      pageId: "page-2",
      userId: "test-user-1",
      audioAssetId: "asset-other",
      status: "ready",
      errorMessage: null,
    });

    const { repo } = createInMemoryPlaybackRepository(sample);
    const router = createPlaybackRouter({ getRepo: () => repo });
    const { owner } = createOwnershipTestClients(router);

    const manifest = await owner.getChapterPlaybackManifest({ chapterId: "ch-1" });
    expect(manifest.pages[1]?.panels[0]?.bubbles[0]?.audio).toEqual({
      status: "ready",
      audioAssetId: null,
      audioUrl: null,
      timingUrl: null,
      durationMs: null,
      errorMessage: null,
    });
  });
});
