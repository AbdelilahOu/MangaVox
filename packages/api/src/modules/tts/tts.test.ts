import type { BubbleAudioStatus } from "@MangaVox/db/schema/audio";
import type { ChapterAudioStatus, ChapterStatus } from "@MangaVox/db/schema/manga";
import { createRouterClient, ORPCError } from "@orpc/server";
import { describe, expect, it, vi } from "vite-plus/test";

import type { Context } from "../../context";
import { createTestDb, createTestSession } from "../../test-helpers";
import type { MediaObject, MediaStoragePort } from "../volumes/volumes.ports";
import type { AudioWorkflowPort, TtsPort } from "./tts.ports";
import { createTtsRouter } from "./tts.router";
import {
  AUDIO_MPEG_CONTENT_TYPE,
  DEFAULT_TTS_MODEL_ID,
  TIMING_JSON_CONTENT_TYPE,
  audioTimingSchema,
  buildAudioMediaUrl,
  buildAudioR2Key,
  buildAudioTimingUrl,
  buildTimingR2Key,
  computeTtsContentHash,
  type AudioTiming,
} from "./tts.schemas";
import {
  getAudioAssetMedia,
  getAudioAssetTiming,
  getChapterAudioContext,
  markBubbleAudioFailed,
  markChapterAudioCompleted,
  markChapterAudioFailed,
  markChapterAudioGenerating,
  synthesizeBubbleWithCache,
  type AudioAssetRecord,
  type BubbleAudioRecord,
  type TtsChapterRecord,
  type TtsCharacterRecord,
  type TtsPageRecord,
  type TtsPanelRecord,
  type TtsRepository,
  type TtsSpeechBubbleRecord,
  type UserQuotaRecord,
} from "./tts.service";

type InMemoryTtsStore = {
  chapters: TtsChapterRecord[];
  pages: TtsPageRecord[];
  panels: TtsPanelRecord[];
  characters: TtsCharacterRecord[];
  bubbles: TtsSpeechBubbleRecord[];
  audioAssets: AudioAssetRecord[];
  bubbleAudios: BubbleAudioRecord[];
  quotas: UserQuotaRecord[];
};

function createInMemoryTtsRepository(initial?: Partial<InMemoryTtsStore>): {
  store: InMemoryTtsStore;
  repo: TtsRepository;
} {
  const store: InMemoryTtsStore = {
    chapters: [...(initial?.chapters ?? [])],
    pages: [...(initial?.pages ?? [])],
    panels: [...(initial?.panels ?? [])],
    characters: [...(initial?.characters ?? [])],
    bubbles: [...(initial?.bubbles ?? [])],
    audioAssets: [...(initial?.audioAssets ?? [])],
    bubbleAudios: [...(initial?.bubbleAudios ?? [])],
    quotas: [...(initial?.quotas ?? [])],
  };

  const repo: TtsRepository = {
    async findChapter(chapterId, userId) {
      return store.chapters.find((c) => c.id === chapterId && c.userId === userId) ?? null;
    },
    async findPage(pageId, userId) {
      return store.pages.find((p) => p.id === pageId && p.userId === userId) ?? null;
    },
    async findSpeechBubble(speechBubbleId, userId) {
      return store.bubbles.find((b) => b.id === speechBubbleId && b.userId === userId) ?? null;
    },
    async listChapterPages(chapterId, userId) {
      return store.pages
        .filter((p) => p.chapterId === chapterId && p.userId === userId)
        .sort((a, b) => a.pageNumber - b.pageNumber);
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
    async listVolumeCharacters(volumeId, userId) {
      return store.characters
        .filter((c) => c.volumeId === volumeId && c.userId === userId)
        .sort((a, b) => a.name.localeCompare(b.name));
    },
    async listBubbleAudiosForChapter(chapterId, userId) {
      return store.bubbleAudios.filter((b) => b.chapterId === chapterId && b.userId === userId);
    },
    async findAudioAssetById(audioAssetId, userId) {
      return store.audioAssets.find((a) => a.id === audioAssetId && a.userId === userId) ?? null;
    },
    async findAudioAssetsByIds(audioAssetIds, userId) {
      const idSet = new Set(audioAssetIds);
      return store.audioAssets.filter((a) => idSet.has(a.id) && a.userId === userId);
    },
    async findAudioAssetByContentHash(userId, contentHash) {
      return (
        store.audioAssets.find((a) => a.userId === userId && a.contentHash === contentHash) ?? null
      );
    },
    async findAudioAssetsByContentHashes(userId, contentHashes) {
      const hashSet = new Set(contentHashes);
      return store.audioAssets.filter((a) => a.userId === userId && hashSet.has(a.contentHash));
    },
    async insertAudioAsset(row) {
      const existing = store.audioAssets.find(
        (a) => a.userId === row.userId && a.contentHash === row.contentHash,
      );
      if (existing) {
        return existing;
      }
      store.audioAssets.push(row);
      return row;
    },
    async upsertBubbleAudio(row) {
      const existing = store.bubbleAudios.find((b) => b.speechBubbleId === row.speechBubbleId);
      if (existing) {
        existing.audioAssetId = row.audioAssetId;
        existing.status = row.status;
        existing.errorMessage = row.errorMessage;
        return;
      }
      store.bubbleAudios.push({
        id: row.id,
        speechBubbleId: row.speechBubbleId,
        chapterId: row.chapterId,
        pageId: row.pageId,
        userId: row.userId,
        audioAssetId: row.audioAssetId,
        status: row.status,
        errorMessage: row.errorMessage,
      });
    },
    async updateChapterAudioStatus(chapterId, userId, patch) {
      const target = store.chapters.find((c) => c.id === chapterId && c.userId === userId);
      if (!target) return;
      target.audioStatus = patch.audioStatus;
      target.audioErrorMessage = patch.audioErrorMessage;
      if (patch.audioWorkflowInstanceId !== undefined) {
        target.audioWorkflowInstanceId = patch.audioWorkflowInstanceId;
      }
    },
    async findOrCreateUserQuota(userId, now = new Date()) {
      const existing = store.quotas.find((q) => q.userId === userId);
      if (existing) {
        return existing;
      }
      const created: UserQuotaRecord = {
        userId,
        monthlyCharLimit: 50_000,
        monthlyCharUsed: 0,
        monthlyPageLimit: 100,
        monthlyPageUsed: 0,
        periodStart: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
      };
      store.quotas.push(created);
      return created;
    },
    async incrementUserCharUsage(userId, charCount) {
      const existing = store.quotas.find((q) => q.userId === userId);
      if (!existing) return null;
      if (existing.monthlyCharUsed + charCount > existing.monthlyCharLimit) {
        return null;
      }
      existing.monthlyCharUsed += charCount;
      return existing;
    },
  };

  return { store, repo };
}

function createInMemoryMediaStorage(): {
  objects: Map<string, { bytes: Uint8Array; contentType: string }>;
  storage: MediaStoragePort;
} {
  const objects = new Map<string, { bytes: Uint8Array; contentType: string }>();

  const storage: MediaStoragePort = {
    async put(key, data, options) {
      const bytes = data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array(data);
      objects.set(key, { bytes, contentType: options.contentType });
    },
    async get(key): Promise<MediaObject | null> {
      const found = objects.get(key);
      if (!found) return null;
      return {
        body: new Uint8Array(found.bytes),
        contentType: found.contentType,
        size: found.bytes.byteLength,
        etag: `"etag-${key}"`,
      };
    },
    async delete(key) {
      objects.delete(key);
    },
    async deleteMany(keys) {
      for (const key of keys) {
        objects.delete(key);
      }
    },
  };

  return { objects, storage };
}

function seedFixture(
  overrides: {
    ownerId?: string;
    chapterStatus?: ChapterStatus;
    audioStatus?: ChapterAudioStatus;
    monthlyCharLimit?: number;
    monthlyCharUsed?: number;
    bubbleAudios?: BubbleAudioRecord[];
    audioAssets?: AudioAssetRecord[];
  } = {},
) {
  const ownerId = overrides.ownerId ?? "test-user-1";
  return createInMemoryTtsRepository({
    chapters: [
      {
        id: "ch-1",
        volumeId: "vol-1",
        userId: ownerId,
        title: "Chapter 1",
        chapterNumber: 1,
        status: overrides.chapterStatus ?? "parsed",
        audioStatus: overrides.audioStatus ?? "idle",
        audioWorkflowInstanceId: null,
        audioErrorMessage: null,
      },
    ],
    pages: [
      { id: "page-1", chapterId: "ch-1", userId: ownerId, pageNumber: 1 },
      { id: "page-2", chapterId: "ch-1", userId: ownerId, pageNumber: 2 },
    ],
    panels: [
      { id: "panel-1", pageId: "page-1", userId: ownerId, orderIndex: 0 },
      { id: "panel-2", pageId: "page-2", userId: ownerId, orderIndex: 0 },
    ],
    characters: [
      {
        id: "char-akira",
        volumeId: "vol-1",
        userId: ownerId,
        name: "Akira",
        voiceId: "voice-akira-1",
      },
    ],
    bubbles: [
      {
        id: "bubble-1",
        panelId: "panel-1",
        pageId: "page-1",
        userId: ownerId,
        characterId: "char-akira",
        orderIndex: 0,
        text: "Watch out!",
        speakerName: "Akira",
        emotion: "shout",
        isNarration: false,
      },
      {
        id: "bubble-2",
        panelId: "panel-2",
        pageId: "page-2",
        userId: ownerId,
        characterId: "char-akira",
        orderIndex: 0,
        text: "Let us go.",
        speakerName: "Akira",
        emotion: "neutral",
        isNarration: false,
      },
    ],
    audioAssets: overrides.audioAssets ?? [],
    bubbleAudios: overrides.bubbleAudios ?? [],
    quotas: [
      {
        userId: ownerId,
        monthlyCharLimit: overrides.monthlyCharLimit ?? 1000,
        monthlyCharUsed: overrides.monthlyCharUsed ?? 0,
        monthlyPageLimit: 100,
        monthlyPageUsed: 0,
        periodStart: new Date(Date.UTC(2026, 0, 1)),
      },
    ],
  });
}

function createClients(
  repo: TtsRepository,
  options: { audioWorkflow?: AudioWorkflowPort; mediaStorage?: MediaStoragePort } = {},
) {
  const router = createTtsRouter({ getRepo: () => repo });
  const db = createTestDb();
  const makeClient = (session: Context["session"]) =>
    createRouterClient(router, {
      context: {
        session,
        db,
        audioWorkflow: options.audioWorkflow,
        mediaStorage: options.mediaStorage,
      },
    });

  return {
    anonymous: makeClient(null),
    owner: makeClient(createTestSession({ user: { id: "test-user-1" } })),
    otherUser: makeClient(createTestSession({ user: { id: "test-user-2" } })),
  };
}

const SAMPLE_TIMING: AudioTiming = {
  durationMs: 920,
  wordTimings: [
    { word: "Watch", startMs: 0, endMs: 410 },
    { word: "out!", startMs: 450, endMs: 920 },
  ],
  characterTimings: [
    { character: "W", startMs: 0, endMs: 100 },
    { character: "a", startMs: 100, endMs: 200 },
  ],
};

describe("tts.schemas", () => {
  it("computes deterministic SHA-256 content hashes and user-scoped keys", async () => {
    const hashA = await computeTtsContentHash({
      text: "  Watch out! ",
      voiceId: "voice-akira-1",
      emotion: " SHOUT ",
      modelId: DEFAULT_TTS_MODEL_ID,
    });
    const hashB = await computeTtsContentHash({
      text: "Watch out!",
      voiceId: "voice-akira-1",
      emotion: "shout",
      modelId: DEFAULT_TTS_MODEL_ID,
    });
    const hashDifferentVoice = await computeTtsContentHash({
      text: "Watch out!",
      voiceId: "voice-other-2",
      emotion: "shout",
      modelId: DEFAULT_TTS_MODEL_ID,
    });
    const hashDifferentEmotion = await computeTtsContentHash({
      text: "Watch out!",
      voiceId: "voice-akira-1",
      emotion: "whisper",
      modelId: DEFAULT_TTS_MODEL_ID,
    });

    expect(hashA).toMatch(/^[a-f0-9]{64}$/);
    expect(hashA).toBe(hashB);
    expect(hashA).not.toBe(hashDifferentVoice);
    expect(hashA).not.toBe(hashDifferentEmotion);

    expect(buildAudioR2Key("test-user-1", hashA)).toBe(`users/test-user-1/audio/${hashA}.mp3`);
    expect(buildTimingR2Key("test-user-1", hashA)).toBe(
      `users/test-user-1/audio/${hashA}.timing.json`,
    );
    expect(buildAudioMediaUrl("asset-1")).toBe("/api/media/audio/asset-1");
    expect(buildAudioTimingUrl("asset-1")).toBe("/api/media/audio/asset-1/timing");
  });

  it("validates timing payloads strictly", () => {
    expect(audioTimingSchema.parse(SAMPLE_TIMING)).toEqual(SAMPLE_TIMING);

    expect(() =>
      audioTimingSchema.parse({
        durationMs: 500,
        wordTimings: [{ word: "bad", startMs: 300, endMs: 100 }],
      }),
    ).toThrow();

    expect(() =>
      audioTimingSchema.parse({
        durationMs: 500,
        wordTimings: [],
        extra: true,
      }),
    ).toThrow();
  });
});

describe("tts.service R2 cache, quota enforcement, and private media reads", () => {
  it("synthesizes on cache miss, persists MP3 + timing JSON to R2, bills quota, and reuses cache on hit", async () => {
    const { store, repo } = seedFixture({ monthlyCharLimit: 500, monthlyCharUsed: 0 });
    const { objects, storage } = createInMemoryMediaStorage();
    const db = createTestDb();

    const synthesizeWithTimestamps = vi
      .fn<TtsPort["synthesizeWithTimestamps"]>()
      .mockResolvedValue({
        audioBytes: new Uint8Array([0x49, 0x44, 0x33, 0x01]),
        contentType: AUDIO_MPEG_CONTENT_TYPE,
        timing: SAMPLE_TIMING,
      });
    const ttsPort: TtsPort = { synthesizeWithTimestamps };

    // First call: cache miss
    const first = await synthesizeBubbleWithCache({
      db,
      userId: "test-user-1",
      chapterId: "ch-1",
      pageId: "page-1",
      speechBubbleId: "bubble-1",
      text: "Watch out!",
      voiceId: "voice-akira-1",
      emotion: "shout",
      ttsPort,
      mediaStorage: storage,
      repo,
    });

    expect(first.cacheHit).toBe(false);
    expect(first.durationMs).toBe(920);
    expect(first.charCount).toBe("Watch out!".length);
    expect(synthesizeWithTimestamps).toHaveBeenCalledTimes(1);
    expect(store.quotas[0]?.monthlyCharUsed).toBe("Watch out!".length);
    expect(store.audioAssets).toHaveLength(1);
    expect(store.bubbleAudios[0]?.status).toBe("ready");
    expect(store.bubbleAudios[0]?.audioAssetId).toBe(first.audioAssetId);

    const expectedAudioKey = buildAudioR2Key("test-user-1", first.contentHash);
    const expectedTimingKey = buildTimingR2Key("test-user-1", first.contentHash);
    expect(objects.get(expectedAudioKey)?.contentType).toBe(AUDIO_MPEG_CONTENT_TYPE);
    expect(objects.get(expectedTimingKey)?.contentType).toBe(TIMING_JSON_CONTENT_TYPE);

    // Second call with identical content hash: cache hit bypasses TTS & quota
    const second = await synthesizeBubbleWithCache({
      db,
      userId: "test-user-1",
      chapterId: "ch-1",
      pageId: "page-2",
      speechBubbleId: "bubble-2",
      text: "  Watch out! ",
      voiceId: "voice-akira-1",
      emotion: "SHOUT",
      ttsPort,
      mediaStorage: storage,
      repo,
    });

    expect(second.cacheHit).toBe(true);
    expect(second.audioAssetId).toBe(first.audioAssetId);
    expect(synthesizeWithTimestamps).toHaveBeenCalledTimes(1);
    expect(store.quotas[0]?.monthlyCharUsed).toBe("Watch out!".length);
    expect(store.audioAssets).toHaveLength(1);

    // Private media & timing reads succeed for owner, fail with NOT_FOUND for another user
    const media = await getAudioAssetMedia(
      { db, userId: "test-user-1", mediaStorage: storage, repo },
      { audioAssetId: first.audioAssetId },
    );
    expect(media.object.contentType).toBe(AUDIO_MPEG_CONTENT_TYPE);

    const timing = await getAudioAssetTiming(
      { db, userId: "test-user-1", mediaStorage: storage, repo },
      { audioAssetId: first.audioAssetId },
    );
    expect(timing.object.contentType).toBe(TIMING_JSON_CONTENT_TYPE);

    await expect(
      getAudioAssetMedia(
        { db, userId: "test-user-2", mediaStorage: storage, repo },
        { audioAssetId: first.audioAssetId },
      ),
    ).rejects.toSatisfy((err: unknown) => err instanceof ORPCError && err.code === "NOT_FOUND");

    await expect(
      getAudioAssetTiming(
        { db, userId: "test-user-2", mediaStorage: storage, repo },
        { audioAssetId: first.audioAssetId },
      ),
    ).rejects.toSatisfy((err: unknown) => err instanceof ORPCError && err.code === "NOT_FOUND");
  });

  it("isolates cache by userId so a second user never shares another user's audioAsset", async () => {
    const { store, repo } = seedFixture({ monthlyCharLimit: 500 });
    const { storage } = createInMemoryMediaStorage();
    const db = createTestDb();

    const synthesizeWithTimestamps = vi
      .fn<TtsPort["synthesizeWithTimestamps"]>()
      .mockResolvedValue({
        audioBytes: new Uint8Array([1, 2, 3]),
        contentType: AUDIO_MPEG_CONTENT_TYPE,
        timing: SAMPLE_TIMING,
      });
    const ttsPort: TtsPort = { synthesizeWithTimestamps };

    const user1Result = await synthesizeBubbleWithCache({
      db,
      userId: "test-user-1",
      chapterId: "ch-1",
      pageId: "page-1",
      speechBubbleId: "bubble-1",
      text: "Watch out!",
      voiceId: "voice-akira-1",
      emotion: "shout",
      ttsPort,
      mediaStorage: storage,
      repo,
    });

    const user2Result = await synthesizeBubbleWithCache({
      db,
      userId: "test-user-2",
      chapterId: "ch-2",
      pageId: "page-9",
      speechBubbleId: "bubble-9",
      text: "Watch out!",
      voiceId: "voice-akira-1",
      emotion: "shout",
      ttsPort,
      mediaStorage: storage,
      repo,
    });

    expect(user1Result.cacheHit).toBe(false);
    expect(user2Result.cacheHit).toBe(false);
    expect(user2Result.audioAssetId).not.toBe(user1Result.audioAssetId);
    expect(synthesizeWithTimestamps).toHaveBeenCalledTimes(2);
    expect(store.audioAssets).toHaveLength(2);
  });

  it("throws TOO_MANY_REQUESTS before calling TtsPort when quota is exceeded", async () => {
    const { store, repo } = seedFixture({ monthlyCharLimit: 10, monthlyCharUsed: 5 });
    const { storage } = createInMemoryMediaStorage();
    const db = createTestDb();

    const synthesizeWithTimestamps = vi.fn<TtsPort["synthesizeWithTimestamps"]>();
    const ttsPort: TtsPort = { synthesizeWithTimestamps };

    await expect(
      synthesizeBubbleWithCache({
        db,
        userId: "test-user-1",
        chapterId: "ch-1",
        pageId: "page-1",
        speechBubbleId: "bubble-1",
        text: "Watch out!", // 10 chars, exceeds remaining 5
        voiceId: "voice-akira-1",
        emotion: "shout",
        ttsPort,
        mediaStorage: storage,
        repo,
      }),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "TOO_MANY_REQUESTS",
    );

    expect(synthesizeWithTimestamps).not.toHaveBeenCalled();
    expect(store.quotas[0]?.monthlyCharUsed).toBe(5);
  });

  it("tracks workflow status transitions including partial bubble failure", async () => {
    const { store, repo } = seedFixture();
    const db = createTestDb();

    const ctx = await getChapterAudioContext(db, {
      chapterId: "ch-1",
      userId: "test-user-1",
      repo,
    });
    expect(ctx.bubbles.map((b) => b.speechBubbleId)).toEqual(["bubble-1", "bubble-2"]);
    expect(ctx.bubbles[0]?.voiceId).toBe("voice-akira-1");

    await markChapterAudioGenerating(db, { chapterId: "ch-1", userId: "test-user-1", repo });
    expect(store.chapters[0]?.audioStatus).toBe("generating");

    await repo.upsertBubbleAudio({
      id: "ba-1",
      speechBubbleId: "bubble-1",
      chapterId: "ch-1",
      pageId: "page-1",
      userId: "test-user-1",
      audioAssetId: "asset-1",
      status: "ready",
      errorMessage: null,
    });
    await markBubbleAudioFailed(db, {
      speechBubbleId: "bubble-2",
      chapterId: "ch-1",
      pageId: "page-2",
      userId: "test-user-1",
      errorMessage: "ElevenLabs TTS request failed with status 503",
      repo,
    });

    const partial = await markChapterAudioCompleted(db, {
      chapterId: "ch-1",
      userId: "test-user-1",
      repo,
    });
    expect(partial).toEqual({
      audioStatus: "failed",
      readyBubbleCount: 1,
      failedBubbleCount: 1,
    });
    expect(store.chapters[0]?.audioStatus).toBe("failed");

    await markChapterAudioFailed(db, {
      chapterId: "ch-1",
      userId: "test-user-1",
      errorMessage: "Workflow aborted",
      repo,
    });
    expect(store.chapters[0]?.audioErrorMessage).toBe("Workflow aborted");
  });
});

describe("tts.router ownership, quota guard, and retry procedures", () => {
  it("enforces UNAUTHORIZED for anonymous and NOT_FOUND for a second user", async () => {
    const { repo } = seedFixture();
    const enqueueChapterAudio = vi
      .fn<AudioWorkflowPort["enqueueChapterAudio"]>()
      .mockResolvedValue({ instanceId: "wf-audio-1" });
    const { anonymous, otherUser } = createClients(repo, {
      audioWorkflow: { enqueueChapterAudio },
    });

    await expect(anonymous.startChapterAudio({ chapterId: "ch-1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "UNAUTHORIZED",
    );
    await expect(anonymous.getChapterAudio({ chapterId: "ch-1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "UNAUTHORIZED",
    );
    await expect(anonymous.retryBubbleAudio({ speechBubbleId: "bubble-1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "UNAUTHORIZED",
    );

    await expect(otherUser.startChapterAudio({ chapterId: "ch-1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "NOT_FOUND",
    );
    await expect(otherUser.getChapterAudio({ chapterId: "ch-1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "NOT_FOUND",
    );
    await expect(otherUser.retryBubbleAudio({ speechBubbleId: "bubble-1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "NOT_FOUND",
    );

    expect(enqueueChapterAudio).not.toHaveBeenCalled();
  });

  it("enforces quota excluding cached bubbles, prevents concurrent runs, and returns media URLs", async () => {
    const cachedHash = await computeTtsContentHash({
      text: "Watch out!",
      voiceId: "voice-akira-1",
      emotion: "shout",
      modelId: DEFAULT_TTS_MODEL_ID,
    });

    // "Watch out!" (10 chars) is cached; "Let us go." (10 chars) is uncached.
    // Limit = 15, used = 0 -> succeeds only because cached bubble is excluded!
    const { store, repo } = seedFixture({
      monthlyCharLimit: 15,
      monthlyCharUsed: 0,
      audioAssets: [
        {
          id: "asset-cached-1",
          userId: "test-user-1",
          contentHash: cachedHash,
          voiceId: "voice-akira-1",
          modelId: DEFAULT_TTS_MODEL_ID,
          emotion: "shout",
          audioR2Key: buildAudioR2Key("test-user-1", cachedHash),
          timingR2Key: buildTimingR2Key("test-user-1", cachedHash),
          durationMs: 920,
          charCount: 10,
          byteSize: 2048,
        },
      ],
      bubbleAudios: [
        {
          id: "ba-1",
          speechBubbleId: "bubble-1",
          chapterId: "ch-1",
          pageId: "page-1",
          userId: "test-user-1",
          audioAssetId: "asset-cached-1",
          status: "ready" as BubbleAudioStatus,
          errorMessage: null,
        },
      ],
    });

    const enqueueChapterAudio = vi
      .fn<AudioWorkflowPort["enqueueChapterAudio"]>()
      .mockResolvedValueOnce({ instanceId: "wf-audio-start-1" })
      .mockResolvedValueOnce({ instanceId: "wf-audio-retry-2" });
    const { owner } = createClients(repo, {
      audioWorkflow: { enqueueChapterAudio },
    });

    const started = await owner.startChapterAudio({ chapterId: "ch-1" });
    expect(started).toEqual({
      chapterId: "ch-1",
      audioStatus: "queued",
      workflowInstanceId: "wf-audio-start-1",
      totalBubbles: 2,
      estimatedUncachedChars: 10,
    });

    // Concurrent start rejected with CONFLICT
    await expect(owner.startChapterAudio({ chapterId: "ch-1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "CONFLICT",
    );

    // Chapter audio view includes private media & timing URLs
    const view = await owner.getChapterAudio({ chapterId: "ch-1" });
    expect(view.chapter.audioStatus).toBe("queued");
    expect(view.bubbles).toHaveLength(2);
    expect(view.bubbles[0]).toMatchObject({
      speechBubbleId: "bubble-1",
      status: "ready",
      audioAssetId: "asset-cached-1",
      durationMs: 920,
      audioUrl: "/api/media/audio/asset-cached-1",
      timingUrl: "/api/media/audio/asset-cached-1/timing",
    });
    expect(view.bubbles[1]).toMatchObject({
      speechBubbleId: "bubble-2",
      status: "pending",
      audioAssetId: null,
      audioUrl: null,
      timingUrl: null,
    });

    // Simulate failed state so retryBubbleAudio can run
    store.chapters[0]!.audioStatus = "failed";
    const retried = await owner.retryBubbleAudio({ speechBubbleId: "bubble-2" });
    expect(retried).toEqual({
      chapterId: "ch-1",
      speechBubbleId: "bubble-2",
      audioStatus: "queued",
      workflowInstanceId: "wf-audio-retry-2",
    });
    expect(enqueueChapterAudio).toHaveBeenNthCalledWith(2, {
      chapterId: "ch-1",
      userId: "test-user-1",
      bubbleIds: ["bubble-2"],
    });
  });

  it("rejects startChapterAudio with TOO_MANY_REQUESTS when uncached characters exceed quota", async () => {
    const { repo } = seedFixture({ monthlyCharLimit: 10, monthlyCharUsed: 5 });
    const enqueueChapterAudio = vi.fn<AudioWorkflowPort["enqueueChapterAudio"]>();
    const { owner } = createClients(repo, {
      audioWorkflow: { enqueueChapterAudio },
    });

    await expect(owner.startChapterAudio({ chapterId: "ch-1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "TOO_MANY_REQUESTS",
    );
    expect(enqueueChapterAudio).not.toHaveBeenCalled();
  });

  it("rejects startChapterAudio when chapter is not parsed yet", async () => {
    const { repo } = seedFixture({ chapterStatus: "parsing" });
    const enqueueChapterAudio = vi.fn<AudioWorkflowPort["enqueueChapterAudio"]>();
    const { owner } = createClients(repo, {
      audioWorkflow: { enqueueChapterAudio },
    });

    await expect(owner.startChapterAudio({ chapterId: "ch-1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "BAD_REQUEST",
    );
    expect(enqueueChapterAudio).not.toHaveBeenCalled();
  });
});
