import type { Database } from "@MangaVox/db";
import {
  character,
  panel,
  speechBubble,
  type ChapterStatus,
  type PageStatus,
  type ReadingDirection,
} from "@MangaVox/db/schema/manga";
import { createRouterClient, ORPCError } from "@orpc/server";
import { describe, expect, it, vi } from "vite-plus/test";

import type { Context } from "../../context";
import { createTestDb, createTestSession } from "../../test-helpers";
import type { ChapterWorkflowPort, VisionParserPort } from "./analysis.ports";
import { createAnalysisRouter } from "./analysis.router";
import {
  clampNormalizedBox,
  normalizePageAnalysisOrder,
  pageAnalysisSchema,
  type PageAnalysisResult,
} from "./analysis.schemas";
import {
  CHARACTER_INSERT_CHUNK_SIZE,
  PANEL_INSERT_CHUNK_SIZE,
  SPEECH_BUBBLE_INSERT_CHUNK_SIZE,
  chunkArray,
  createDrizzleAnalysisRepository,
  getChapterParseContext,
  markChapterParseCompleted,
  markChapterParseFailed,
  markChapterParsing,
  markPageParseFailed,
  markPageParsing,
  persistPageAnalysis,
  type AnalysisRepository,
  type ChapterRecord,
  type CharacterRecord,
  type PageRecord,
  type PanelRecord,
  type SpeechBubbleRecord,
  type VolumeRecord,
} from "./analysis.service";

type InMemoryStore = {
  volumes: VolumeRecord[];
  chapters: ChapterRecord[];
  pages: PageRecord[];
  panels: PanelRecord[];
  characters: CharacterRecord[];
  bubbles: SpeechBubbleRecord[];
};

function createInMemoryAnalysisRepository(initial?: Partial<InMemoryStore>): {
  store: InMemoryStore;
  repo: AnalysisRepository;
} {
  const store: InMemoryStore = {
    volumes: [...(initial?.volumes ?? [])],
    chapters: [...(initial?.chapters ?? [])],
    pages: [...(initial?.pages ?? [])],
    panels: [...(initial?.panels ?? [])],
    characters: [...(initial?.characters ?? [])],
    bubbles: [...(initial?.bubbles ?? [])],
  };

  const repo: AnalysisRepository = {
    async findChapter(chapterId, userId) {
      return store.chapters.find((c) => c.id === chapterId && c.userId === userId) ?? null;
    },
    async findVolume(volumeId, userId) {
      return store.volumes.find((v) => v.id === volumeId && v.userId === userId) ?? null;
    },
    async findPage(pageId, userId) {
      return store.pages.find((p) => p.id === pageId && p.userId === userId) ?? null;
    },
    async listChapterPages(chapterId, userId) {
      return store.pages
        .filter((p) => p.chapterId === chapterId && p.userId === userId)
        .sort((a, b) => a.pageNumber - b.pageNumber);
    },
    async listVolumeCharacters(volumeId, userId) {
      return store.characters
        .filter((c) => c.volumeId === volumeId && c.userId === userId)
        .sort((a, b) => a.name.localeCompare(b.name));
    },
    async listPanelsForPages(pageIds, userId) {
      const idSet = new Set(pageIds);
      return store.panels
        .filter((p) => idSet.has(p.pageId) && p.userId === userId)
        .sort((a, b) => a.orderIndex - b.orderIndex);
    },
    async listBubblesForPages(pageIds, userId) {
      const idSet = new Set(pageIds);
      return store.bubbles
        .filter((b) => idSet.has(b.pageId) && b.userId === userId)
        .sort((a, b) => a.orderIndex - b.orderIndex);
    },
    async updateChapterStatus(chapterId, userId, patch) {
      const target = store.chapters.find((c) => c.id === chapterId && c.userId === userId);
      if (!target) return;
      target.status = patch.status;
      target.errorMessage = patch.errorMessage;
      if (patch.workflowInstanceId !== undefined) {
        target.workflowInstanceId = patch.workflowInstanceId;
      }
    },
    async updatePageStatus(pageId, userId, patch) {
      const target = store.pages.find((p) => p.id === pageId && p.userId === userId);
      if (!target) return;
      target.status = patch.status;
      target.errorMessage = patch.errorMessage;
    },
    async resetFailedPagesToUploaded(chapterId, userId) {
      let count = 0;
      for (const p of store.pages) {
        if (p.chapterId === chapterId && p.userId === userId && p.status === "failed") {
          p.status = "uploaded";
          p.errorMessage = null;
          count += 1;
        }
      }
      return count;
    },
    async insertCharacters(rows) {
      for (const row of rows) {
        const exists = store.characters.some(
          (c) =>
            c.volumeId === row.volumeId &&
            c.userId === row.userId &&
            c.name.toLowerCase() === row.name.toLowerCase(),
        );
        if (!exists) {
          store.characters.push({
            id: row.id,
            volumeId: row.volumeId,
            userId: row.userId,
            name: row.name,
            description: null,
            voiceId: null,
          });
        }
      }
    },
    async replacePagePanelsAndBubbles({ pageId, userId, panels, bubbles }) {
      store.bubbles = store.bubbles.filter((b) => !(b.pageId === pageId && b.userId === userId));
      store.panels = store.panels.filter((p) => !(p.pageId === pageId && p.userId === userId));
      store.panels.push(...panels);
      store.bubbles.push(...bubbles);
    },
  };

  return { store, repo };
}

function seedFixture(
  overrides: {
    ownerId?: string;
    readingDirection?: ReadingDirection;
    chapterStatus?: ChapterStatus;
    workflowInstanceId?: string | null;
    pageStatuses?: PageStatus[];
  } = {},
) {
  const ownerId = overrides.ownerId ?? "test-user-1";
  const readingDirection = overrides.readingDirection ?? "rtl";
  const chapterStatus = overrides.chapterStatus ?? "uploading";
  const workflowInstanceId = overrides.workflowInstanceId ?? null;
  const pageStatuses = overrides.pageStatuses ?? ["uploaded", "uploaded"];

  return createInMemoryAnalysisRepository({
    volumes: [
      {
        id: "vol-1",
        userId: ownerId,
        readingDirection,
      },
    ],
    chapters: [
      {
        id: "ch-1",
        volumeId: "vol-1",
        userId: ownerId,
        title: "Chapter 1",
        chapterNumber: 1,
        status: chapterStatus,
        pageCount: pageStatuses.length,
        errorMessage: null,
        workflowInstanceId,
      },
    ],
    pages: pageStatuses.map((status, index) => ({
      id: `page-${index + 1}`,
      chapterId: "ch-1",
      userId: ownerId,
      pageNumber: index + 1,
      r2Key: `users/${ownerId}/volumes/vol-1/chapters/ch-1/pages/${index + 1}.webp`,
      width: 1200,
      height: 1800,
      status,
      errorMessage: status === "failed" ? "Vision timeout" : null,
    })),
  });
}

function createClients(repo: AnalysisRepository, chapterWorkflow?: ChapterWorkflowPort) {
  const router = createAnalysisRouter({ getRepo: () => repo });
  const db = createTestDb();
  const makeClient = (session: Context["session"]) =>
    createRouterClient(router, {
      context: { session, db, chapterWorkflow },
    });

  return {
    anonymous: makeClient(null),
    owner: makeClient(createTestSession({ user: { id: "test-user-1" } })),
    otherUser: makeClient(createTestSession({ user: { id: "test-user-2" } })),
  };
}

describe("analysis.schemas", () => {
  it("validates normalized [0..1000] boxes and rejects out-of-bounds or extra fields", () => {
    const valid: PageAnalysisResult = {
      panels: [
        {
          box: { x: 10, y: 20, w: 400, h: 300 },
          bubbles: [
            {
              box: { x: 40, y: 50, w: 120, h: 80 },
              text: "Watch out!",
              speakerName: "Akira",
              emotion: "shout",
              isNarration: false,
            },
          ],
        },
      ],
    };

    expect(pageAnalysisSchema.parse(valid)).toEqual(valid);

    // Negative coordinate rejected
    expect(() =>
      pageAnalysisSchema.parse({
        panels: [{ box: { x: -5, y: 0, w: 100, h: 100 }, bubbles: [] }],
      }),
    ).toThrow();

    // x + w > 1000 rejected
    expect(() =>
      pageAnalysisSchema.parse({
        panels: [{ box: { x: 700, y: 0, w: 400, h: 100 }, bubbles: [] }],
      }),
    ).toThrow();

    // y + h > 1000 rejected
    expect(() =>
      pageAnalysisSchema.parse({
        panels: [{ box: { x: 0, y: 800, w: 100, h: 250 }, bubbles: [] }],
      }),
    ).toThrow();

    // Unknown property rejected (.strict())
    expect(() =>
      pageAnalysisSchema.parse({
        panels: [],
        unexpected: true,
      }),
    ).toThrow();
  });

  it("clamps and rounds bounding boxes safely into [0..1000]", () => {
    expect(clampNormalizedBox({ x: -12.4, y: 10.6, w: 1200, h: 995.2 })).toEqual({
      x: 0,
      y: 11,
      w: 1000,
      h: 989,
    });

    expect(clampNormalizedBox({ x: 950, y: 900, w: 100, h: 200 })).toEqual({
      x: 950,
      y: 900,
      w: 50,
      h: 100,
    });

    expect(() => clampNormalizedBox({ x: Number.NaN, y: 0, w: 10, h: 10 })).toThrow(RangeError);
  });

  it("normalizes panels and bubbles in RTL and LTR reading order", () => {
    const unordered: PageAnalysisResult = {
      panels: [
        // Bottom-left panel
        {
          box: { x: 20, y: 520, w: 440, h: 450 },
          bubbles: [
            {
              box: { x: 40, y: 540, w: 150, h: 80 },
              text: "Bottom-left bubble",
              speakerName: "Ken",
              emotion: "neutral",
              isNarration: false,
            },
          ],
        },
        // Top-left panel
        {
          box: { x: 20, y: 20, w: 440, h: 440 },
          bubbles: [
            {
              box: { x: 40, y: 50, w: 140, h: 90 },
              text: "Top-left left bubble",
              speakerName: "Ken",
              emotion: "neutral",
              isNarration: false,
            },
            {
              box: { x: 260, y: 55, w: 150, h: 90 },
              text: "Top-left right bubble",
              speakerName: "Akira",
              emotion: "excited",
              isNarration: false,
            },
          ],
        },
        // Top-right panel
        {
          box: { x: 520, y: 25, w: 450, h: 440 },
          bubbles: [
            {
              box: { x: 750, y: 50, w: 150, h: 80 },
              text: "Top-right bubble",
              speakerName: "Akira",
              emotion: "neutral",
              isNarration: false,
            },
          ],
        },
        // Bottom-right panel
        {
          box: { x: 520, y: 525, w: 450, h: 450 },
          bubbles: [
            {
              box: { x: 740, y: 545, w: 150, h: 80 },
              text: "Bottom-right bubble",
              speakerName: "Akira",
              emotion: "sad",
              isNarration: false,
            },
          ],
        },
      ],
    };

    const rtl = normalizePageAnalysisOrder(unordered, "rtl");
    expect(rtl.panels.map((p) => p.bubbles[0]?.text)).toEqual([
      "Top-right bubble",
      "Top-left right bubble",
      "Bottom-right bubble",
      "Bottom-left bubble",
    ]);
    expect(rtl.panels[1]?.bubbles.map((b) => b.text)).toEqual([
      "Top-left right bubble",
      "Top-left left bubble",
    ]);

    const ltr = normalizePageAnalysisOrder(unordered, "ltr");
    expect(ltr.panels.map((p) => p.bubbles[0]?.text)).toEqual([
      "Top-left left bubble",
      "Top-right bubble",
      "Bottom-left bubble",
      "Bottom-right bubble",
    ]);
    expect(ltr.panels[0]?.bubbles.map((b) => b.text)).toEqual([
      "Top-left left bubble",
      "Top-left right bubble",
    ]);
  });
});

describe("analysis.service persistence & character deduplication", () => {
  it("deduplicates volume characters case-insensitively across pages and skips narration", async () => {
    const { store, repo } = seedFixture({ readingDirection: "rtl" });
    const db = createTestDb();

    const visionParser: VisionParserPort = {
      parsePage: vi
        .fn<VisionParserPort["parsePage"]>()
        .mockResolvedValueOnce({
          panels: [
            {
              box: { x: 500, y: 20, w: 460, h: 400 },
              bubbles: [
                {
                  box: { x: 760, y: 40, w: 160, h: 80 },
                  text: "Opening line.",
                  speakerName: "Akira",
                  emotion: "neutral",
                  isNarration: false,
                },
                {
                  box: { x: 540, y: 50, w: 160, h: 80 },
                  text: "Second line same speaker.",
                  speakerName: "  akira ",
                  emotion: "excited",
                  isNarration: false,
                },
              ],
            },
            {
              box: { x: 20, y: 20, w: 440, h: 400 },
              bubbles: [
                {
                  box: { x: 40, y: 40, w: 300, h: 70 },
                  text: "Later that night...",
                  speakerName: null,
                  emotion: null,
                  isNarration: true,
                },
              ],
            },
          ],
        })
        .mockResolvedValueOnce({
          panels: [
            {
              box: { x: 20, y: 20, w: 960, h: 450 },
              bubbles: [
                {
                  box: { x: 700, y: 60, w: 200, h: 90 },
                  text: "I remember you.",
                  speakerName: "AKIRA",
                  emotion: "angry",
                  isNarration: false,
                },
                {
                  box: { x: 100, y: 60, w: 200, h: 90 },
                  text: "Who are you?",
                  speakerName: "Kenji",
                  emotion: "scared",
                  isNarration: false,
                },
              ],
            },
          ],
        }),
    };

    await markChapterParsing(db, { chapterId: "ch-1", userId: "test-user-1", repo });
    const parseCtx = await getChapterParseContext(db, {
      chapterId: "ch-1",
      userId: "test-user-1",
      repo,
    });
    const knownCharacters = [...parseCtx.knownCharacters];

    for (const pageItem of parseCtx.pages) {
      await markPageParsing(db, { pageId: pageItem.id, userId: "test-user-1", repo });
      const analysis = await visionParser.parsePage({
        imageBytes: new Uint8Array([1, 2, 3]),
        mimeType: "image/webp",
        readingDirection: parseCtx.readingDirection,
        knownCharacters: [...knownCharacters],
      });
      const persisted = await persistPageAnalysis(db, {
        volumeId: parseCtx.volumeId,
        pageId: pageItem.id,
        userId: "test-user-1",
        readingDirection: parseCtx.readingDirection,
        analysis,
        repo,
      });
      knownCharacters.push(...persisted.newCharacterNames);
    }

    const summary = await markChapterParseCompleted(db, {
      chapterId: "ch-1",
      userId: "test-user-1",
      repo,
    });

    expect(summary).toEqual({ status: "parsed", parsedPageCount: 2, failedPageCount: 0 });
    expect(store.characters.map((c) => c.name)).toEqual(["Akira", "Kenji"]);

    // Page 2 vision call received "Akira" in knownCharacters
    expect(visionParser.parsePage).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ knownCharacters: ["Akira"] }),
    );

    // Narration bubble has null characterId; Akira bubbles share the same characterId
    const akira = store.characters.find((c) => c.name === "Akira");
    const akiraBubbles = store.bubbles.filter((b) => b.speakerName === "Akira");
    expect(akiraBubbles).toHaveLength(3);
    expect(akiraBubbles.every((b) => b.characterId === akira?.id)).toBe(true);

    const narrationBubble = store.bubbles.find((b) => b.isNarration);
    expect(narrationBubble?.characterId).toBeNull();
  });

  it("replaces previous panels and bubbles when re-parsing a page", async () => {
    const { store, repo } = seedFixture({ pageStatuses: ["uploaded"] });
    const db = createTestDb();

    await persistPageAnalysis(db, {
      volumeId: "vol-1",
      pageId: "page-1",
      userId: "test-user-1",
      readingDirection: "rtl",
      analysis: {
        panels: [
          {
            box: { x: 0, y: 0, w: 500, h: 500 },
            bubbles: [
              {
                box: { x: 10, y: 10, w: 100, h: 50 },
                text: "Old text",
                speakerName: "Akira",
                emotion: null,
                isNarration: false,
              },
            ],
          },
        ],
      },
      repo,
    });

    expect(store.bubbles).toHaveLength(1);

    await persistPageAnalysis(db, {
      volumeId: "vol-1",
      pageId: "page-1",
      userId: "test-user-1",
      readingDirection: "rtl",
      analysis: {
        panels: [
          {
            box: { x: 0, y: 0, w: 900, h: 900 },
            bubbles: [
              {
                box: { x: 20, y: 20, w: 150, h: 80 },
                text: "Updated text",
                speakerName: "Akira",
                emotion: "happy",
                isNarration: false,
              },
            ],
          },
        ],
      },
      repo,
    });

    expect(store.panels).toHaveLength(1);
    expect(store.bubbles).toHaveLength(1);
    expect(store.bubbles[0]?.text).toBe("Updated text");
  });
});

describe("analysis.router ownership isolation & retry transitions", () => {
  it("enforces UNAUTHORIZED for anonymous and NOT_FOUND for a second user", async () => {
    const { repo } = seedFixture({ pageStatuses: ["uploaded", "failed"] });
    const enqueueChapterParse = vi
      .fn<ChapterWorkflowPort["enqueueChapterParse"]>()
      .mockResolvedValue({ instanceId: "wf-1" });
    const { anonymous, otherUser } = createClients(repo, { enqueueChapterParse });

    await expect(anonymous.startChapterParse({ chapterId: "ch-1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "UNAUTHORIZED",
    );
    await expect(anonymous.retryChapterParse({ chapterId: "ch-1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "UNAUTHORIZED",
    );
    await expect(anonymous.retryPageParse({ pageId: "page-2" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "UNAUTHORIZED",
    );
    await expect(anonymous.getChapterAnalysis({ chapterId: "ch-1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "UNAUTHORIZED",
    );

    await expect(otherUser.startChapterParse({ chapterId: "ch-1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "NOT_FOUND",
    );
    await expect(otherUser.retryChapterParse({ chapterId: "ch-1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "NOT_FOUND",
    );
    await expect(otherUser.retryPageParse({ pageId: "page-2" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "NOT_FOUND",
    );
    await expect(otherUser.getChapterAnalysis({ chapterId: "ch-1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "NOT_FOUND",
    );

    expect(enqueueChapterParse).not.toHaveBeenCalled();
  });

  it("handles start, conflict, partial page failure, chapter retry, and single-page retry", async () => {
    const { store, repo } = seedFixture({ pageStatuses: ["uploaded", "uploaded"] });
    const db = createTestDb();
    const enqueueChapterParse = vi
      .fn<ChapterWorkflowPort["enqueueChapterParse"]>()
      .mockResolvedValueOnce({ instanceId: "wf-start-1" })
      .mockResolvedValueOnce({ instanceId: "wf-retry-page-2" })
      .mockResolvedValueOnce({ instanceId: "wf-retry-chapter-3" });
    const { owner } = createClients(repo, { enqueueChapterParse });

    // Start parsing
    const started = await owner.startChapterParse({ chapterId: "ch-1" });
    expect(started).toEqual({
      chapterId: "ch-1",
      status: "queued",
      workflowInstanceId: "wf-start-1",
    });
    expect(store.chapters[0]?.status).toBe("queued");

    // Starting again while queued conflicts
    await expect(owner.startChapterParse({ chapterId: "ch-1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "CONFLICT",
    );

    // Simulate page 1 success, page 2 failure
    await markChapterParsing(db, { chapterId: "ch-1", userId: "test-user-1", repo });
    await persistPageAnalysis(db, {
      volumeId: "vol-1",
      pageId: "page-1",
      userId: "test-user-1",
      readingDirection: "rtl",
      analysis: {
        panels: [
          {
            box: { x: 100, y: 100, w: 500, h: 400 },
            bubbles: [
              {
                box: { x: 200, y: 150, w: 200, h: 100 },
                text: "Hello!",
                speakerName: "Akira",
                emotion: "neutral",
                isNarration: false,
              },
            ],
          },
        ],
      },
      repo,
    });
    await markPageParseFailed(db, {
      pageId: "page-2",
      userId: "test-user-1",
      errorMessage: "Gemini vision request failed with status 503",
      repo,
    });
    const completed = await markChapterParseCompleted(db, {
      chapterId: "ch-1",
      userId: "test-user-1",
      repo,
    });
    expect(completed).toEqual({ status: "failed", parsedPageCount: 1, failedPageCount: 1 });
    expect(store.chapters[0]?.status).toBe("failed");

    // Inspect chapter analysis view
    const view = await owner.getChapterAnalysis({ chapterId: "ch-1" });
    expect(view.chapter.status).toBe("failed");
    expect(view.readingDirection).toBe("rtl");
    expect(view.characters).toHaveLength(1);
    expect(view.pages[0]?.panels[0]?.bubbles[0]?.text).toBe("Hello!");
    expect(view.pages[1]?.status).toBe("failed");

    // Retry single failed page
    const pageRetry = await owner.retryPageParse({ pageId: "page-2" });
    expect(pageRetry).toEqual({
      chapterId: "ch-1",
      pageId: "page-2",
      status: "queued",
      workflowInstanceId: "wf-retry-page-2",
    });
    expect(store.pages[1]?.status).toBe("uploaded");
    expect(store.pages[1]?.errorMessage).toBeNull();
    expect(enqueueChapterParse).toHaveBeenNthCalledWith(2, {
      chapterId: "ch-1",
      userId: "test-user-1",
      pageIds: ["page-2"],
    });

    // Fail chapter again and test full chapter retry
    await markPageParseFailed(db, {
      pageId: "page-2",
      userId: "test-user-1",
      errorMessage: "Still failing",
      repo,
    });
    await markChapterParseFailed(db, {
      chapterId: "ch-1",
      userId: "test-user-1",
      errorMessage: "Workflow aborted",
      repo,
    });

    const chapterRetry = await owner.retryChapterParse({ chapterId: "ch-1" });
    expect(chapterRetry).toEqual({
      chapterId: "ch-1",
      status: "queued",
      workflowInstanceId: "wf-retry-chapter-3",
    });
    expect(store.pages[1]?.status).toBe("uploaded");
    expect(store.chapters[0]?.errorMessage).toBeNull();
  });

  it("rejects starting parse when no pages are uploaded or retrying a pending page", async () => {
    const { repo } = seedFixture({ pageStatuses: ["pending"] });
    const enqueueChapterParse = vi
      .fn<ChapterWorkflowPort["enqueueChapterParse"]>()
      .mockResolvedValue({ instanceId: "wf-unused" });
    const { owner } = createClients(repo, { enqueueChapterParse });

    await expect(owner.startChapterParse({ chapterId: "ch-1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "BAD_REQUEST",
    );

    await expect(owner.retryPageParse({ pageId: "page-1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "BAD_REQUEST",
    );

    expect(enqueueChapterParse).not.toHaveBeenCalled();
  });

  it("allows startChapterParse when chapter is queued without a workflowInstanceId", async () => {
    const { store, repo } = seedFixture({
      chapterStatus: "queued",
      workflowInstanceId: null,
      pageStatuses: ["uploaded", "uploaded"],
    });
    const enqueueChapterParse = vi
      .fn<ChapterWorkflowPort["enqueueChapterParse"]>()
      .mockResolvedValue({ instanceId: "wf-after-complete-upload" });
    const { owner } = createClients(repo, { enqueueChapterParse });

    const started = await owner.startChapterParse({ chapterId: "ch-1" });

    expect(started).toEqual({
      chapterId: "ch-1",
      status: "queued",
      workflowInstanceId: "wf-after-complete-upload",
    });
    expect(store.chapters[0]?.status).toBe("queued");
    expect(store.chapters[0]?.workflowInstanceId).toBe("wf-after-complete-upload");
    expect(enqueueChapterParse).toHaveBeenCalledTimes(1);
    expect(enqueueChapterParse).toHaveBeenCalledWith({
      chapterId: "ch-1",
      userId: "test-user-1",
    });
  });

  it("rejects startChapterParse with CONFLICT when chapter is queued with a workflowInstanceId or parsing", async () => {
    const queuedWithWorkflow = seedFixture({
      chapterStatus: "queued",
      workflowInstanceId: "wf-existing-1",
      pageStatuses: ["uploaded"],
    });
    const enqueueQueued = vi
      .fn<ChapterWorkflowPort["enqueueChapterParse"]>()
      .mockResolvedValue({ instanceId: "wf-unused" });
    const { owner: queuedOwner } = createClients(queuedWithWorkflow.repo, {
      enqueueChapterParse: enqueueQueued,
    });

    await expect(queuedOwner.startChapterParse({ chapterId: "ch-1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "CONFLICT",
    );
    expect(enqueueQueued).not.toHaveBeenCalled();

    const parsingChapter = seedFixture({
      chapterStatus: "parsing",
      workflowInstanceId: null,
      pageStatuses: ["uploaded"],
    });
    const enqueueParsing = vi
      .fn<ChapterWorkflowPort["enqueueChapterParse"]>()
      .mockResolvedValue({ instanceId: "wf-unused" });
    const { owner: parsingOwner } = createClients(parsingChapter.repo, {
      enqueueChapterParse: enqueueParsing,
    });

    await expect(parsingOwner.startChapterParse({ chapterId: "ch-1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "CONFLICT",
    );
    expect(enqueueParsing).not.toHaveBeenCalled();
  });
});

describe("createDrizzleAnalysisRepository D1 batch insert chunking", () => {
  function createMockInsertDb() {
    const deleteCalls: unknown[] = [];
    const insertCalls: Array<{ table: unknown; rows: unknown[]; onConflictDoNothing: boolean }> =
      [];

    const db = {
      delete: vi.fn((table: unknown) => ({
        where: vi.fn(async () => {
          deleteCalls.push(table);
        }),
      })),
      insert: vi.fn((table: unknown) => ({
        values: vi.fn((rows: unknown[]) => {
          const entry = { table, rows, onConflictDoNothing: false };
          insertCalls.push(entry);
          const promise = Promise.resolve();
          return Object.assign(promise, {
            onConflictDoNothing: vi.fn(async () => {
              entry.onConflictDoNothing = true;
            }),
          });
        }),
      })),
    } as unknown as Database;

    return { db, deleteCalls, insertCalls };
  }

  it("chunks arrays cleanly and rejects non-positive chunk sizes", () => {
    expect(chunkArray([], 6)).toEqual([]);
    expect(chunkArray([1, 2, 3], 6)).toEqual([[1, 2, 3]]);
    expect(chunkArray([1, 2, 3, 4, 5, 6], 3)).toEqual([
      [1, 2, 3],
      [4, 5, 6],
    ]);
    expect(chunkArray([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(() => chunkArray([1], 0)).toThrow(RangeError);
    expect(() => chunkArray([1], -2)).toThrow(RangeError);
    expect(() => chunkArray([1], 1.5)).toThrow(RangeError);
  });

  it("chunks dense page characters, panels, and speech bubbles under D1's 100-parameter limit", async () => {
    const { db, deleteCalls, insertCalls } = createMockInsertDb();
    const repo = createDrizzleAnalysisRepository(db);

    const characters = Array.from({ length: 12 }, (_, idx) => ({
      id: `char-${idx + 1}`,
      volumeId: "vol-1",
      userId: "test-user-1",
      name: `Character ${idx + 1}`,
    }));

    await repo.insertCharacters(characters);

    const panels: PanelRecord[] = Array.from({ length: 12 }, (_, idx) => ({
      id: `panel-${idx + 1}`,
      pageId: "page-1",
      userId: "test-user-1",
      orderIndex: idx,
      boxX: 0,
      boxY: idx * 50,
      boxW: 400,
      boxH: 40,
    }));

    const bubbles: SpeechBubbleRecord[] = Array.from({ length: 15 }, (_, idx) => ({
      id: `bubble-${idx + 1}`,
      panelId: `panel-${(idx % 12) + 1}`,
      pageId: "page-1",
      userId: "test-user-1",
      characterId: `char-${(idx % 12) + 1}`,
      orderIndex: idx,
      boxX: 10,
      boxY: 10,
      boxW: 100,
      boxH: 40,
      text: `Dialogue line ${idx + 1}`,
      speakerName: `Character ${(idx % 12) + 1}`,
      emotion: "neutral",
      isNarration: false,
    }));

    await repo.replacePagePanelsAndBubbles({
      pageId: "page-1",
      userId: "test-user-1",
      panels,
      bubbles,
    });

    expect(deleteCalls).toEqual([speechBubble, panel]);

    const characterInserts = insertCalls.filter((call) => call.table === character);
    const panelInserts = insertCalls.filter((call) => call.table === panel);
    const bubbleInserts = insertCalls.filter((call) => call.table === speechBubble);

    expect(characterInserts.map((c) => c.rows.length)).toEqual([10, 2]);
    expect(characterInserts.every((c) => c.rows.length <= CHARACTER_INSERT_CHUNK_SIZE)).toBe(true);
    expect(characterInserts.every((c) => c.onConflictDoNothing)).toBe(true);
    expect(characterInserts.flatMap((c) => c.rows)).toEqual(characters);

    expect(panelInserts.map((c) => c.rows.length)).toEqual([10, 2]);
    expect(panelInserts.every((c) => c.rows.length <= PANEL_INSERT_CHUNK_SIZE)).toBe(true);
    expect(panelInserts.flatMap((c) => c.rows)).toEqual(panels);

    expect(bubbleInserts.map((c) => c.rows.length)).toEqual([6, 6, 3]);
    expect(bubbleInserts.every((c) => c.rows.length <= SPEECH_BUBBLE_INSERT_CHUNK_SIZE)).toBe(true);
    expect(bubbleInserts.flatMap((c) => c.rows)).toEqual(bubbles);

    // Every batch stays strictly under D1's 100 bound parameter limit
    const MAX_D1_PARAMS = 100;
    expect(CHARACTER_INSERT_CHUNK_SIZE * 6).toBeLessThan(MAX_D1_PARAMS);
    expect(PANEL_INSERT_CHUNK_SIZE * 8).toBeLessThan(MAX_D1_PARAMS);
    expect(SPEECH_BUBBLE_INSERT_CHUNK_SIZE * 14).toBeLessThan(MAX_D1_PARAMS);
  });

  it("skips insert statements when character, panel, or bubble arrays are empty", async () => {
    const { db, deleteCalls, insertCalls } = createMockInsertDb();
    const repo = createDrizzleAnalysisRepository(db);

    await repo.insertCharacters([]);
    await repo.replacePagePanelsAndBubbles({
      pageId: "page-1",
      userId: "test-user-1",
      panels: [],
      bubbles: [],
    });

    expect(deleteCalls).toEqual([speechBubble, panel]);
    expect(insertCalls).toHaveLength(0);
  });
});
