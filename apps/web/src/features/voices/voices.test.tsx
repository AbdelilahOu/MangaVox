import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { QueryClient, QueryClientProvider } from "@tanstack/solid-query";
import { flush } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  calculateQuotaPercent,
  canStartChapterAudio,
  getChapterAudioStatusMeta,
  getVoicesRefetchInterval,
  hasActiveAudioChapters,
  VOICES_POLL_INTERVAL_MS,
  VoicesScreen,
  type UserQuotaSummary,
  type VoiceProfile,
  type VolumeChapter,
  type VolumeCharacterRosterItem,
  type VolumeDetail,
} from "./index";

const getVolumeMock = vi.fn<(input: { volumeId: string }) => Promise<VolumeDetail>>();
const listVoicesMock = vi.fn<() => Promise<VoiceProfile[]>>();
const listVolumeCharactersMock = vi.fn<
  (input: { volumeId: string }) => Promise<{
    volumeId: string;
    narratorVoiceId: string;
    characters: VolumeCharacterRosterItem[];
  }>
>();
const getMyQuotaMock = vi.fn<() => Promise<UserQuotaSummary>>();
const autoCastMock = vi.fn<
  (input: { volumeId: string; overwrite?: boolean }) => Promise<{
    volumeId: string;
    narratorVoiceId: string;
    updatedCount: number;
    characters: VolumeCharacterRosterItem[];
  }>
>();
const assignVoiceMock = vi.fn<
  (input: { characterId: string; voiceId: string | null }) => Promise<{
    id: string;
    volumeId: string;
    userId: string;
    name: string;
    description: string | null;
    voiceId: string | null;
  }>
>();
const startChapterAudioMock = vi.fn<
  (input: { chapterId: string }) => Promise<{
    chapterId: string;
    audioStatus: "queued";
    workflowInstanceId: string;
    estimatedUncachedChars: number;
  }>
>();

vi.mock("~/utils/orpc", () => ({
  orpc: {
    volumes: {
      listVolumes: {
        queryKey: () => ["volumes", "listVolumes"],
      },
      getVolume: {
        queryKey: (opts?: { input?: { volumeId: string } }) => [
          "volumes",
          "getVolume",
          opts?.input?.volumeId,
        ],
        queryOptions: (opts: { input: { volumeId: string } }) => ({
          queryKey: ["volumes", "getVolume", opts.input.volumeId],
          queryFn: () => getVolumeMock(opts.input),
        }),
      },
    },
    voices: {
      listVoices: {
        queryKey: () => ["voices", "listVoices"],
        queryOptions: () => ({
          queryKey: ["voices", "listVoices"],
          queryFn: () => listVoicesMock(),
        }),
      },
      listVolumeCharacters: {
        queryKey: (opts?: { input?: { volumeId: string } }) => [
          "voices",
          "listVolumeCharacters",
          opts?.input?.volumeId,
        ],
        queryOptions: (opts: { input: { volumeId: string } }) => ({
          queryKey: ["voices", "listVolumeCharacters", opts.input.volumeId],
          queryFn: () => listVolumeCharactersMock(opts.input),
        }),
      },
      autoCastVolumeCharacters: {
        mutationOptions: () => ({
          mutationFn: (input: { volumeId: string; overwrite?: boolean }) => autoCastMock(input),
        }),
      },
      assignCharacterVoice: {
        mutationOptions: () => ({
          mutationFn: (input: { characterId: string; voiceId: string | null }) =>
            assignVoiceMock(input),
        }),
      },
    },
    quotas: {
      getMyQuota: {
        queryKey: () => ["quotas", "getMyQuota"],
        queryOptions: () => ({
          queryKey: ["quotas", "getMyQuota"],
          queryFn: () => getMyQuotaMock(),
        }),
      },
    },
    tts: {
      startChapterAudio: {
        mutationOptions: () => ({
          mutationFn: (input: { chapterId: string }) => startChapterAudioMock(input),
        }),
      },
    },
  },
}));

const SAMPLE_VOICES: VoiceProfile[] = [
  {
    voiceId: "voice-george",
    name: "George",
    gender: "male",
    tone: "warm-narrator",
    description: "Warm narrator voice.",
    isNarratorDefault: true,
    previewUrl: null,
  },
  {
    voiceId: "voice-rachel",
    name: "Rachel",
    gender: "female",
    tone: "calm-expressive",
    description: "Clear expressive voice.",
    isNarratorDefault: false,
    previewUrl: null,
  },
  {
    voiceId: "voice-adam",
    name: "Adam",
    gender: "male",
    tone: "deep-commanding",
    description: "Deep commanding voice.",
    isNarratorDefault: false,
    previewUrl: null,
  },
];

function makeChapter(overrides: Partial<VolumeChapter> = {}): VolumeChapter {
  const now = new Date("2026-04-01T12:00:00Z");
  return {
    id: "ch-1",
    volumeId: "vol-1",
    userId: "test-user-1",
    title: "First Strike",
    chapterNumber: 1,
    status: "parsed",
    pageCount: 18,
    errorMessage: null,
    workflowInstanceId: null,
    audioStatus: "idle",
    audioWorkflowInstanceId: null,
    audioErrorMessage: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeVolume(overrides: Partial<VolumeDetail> = {}): VolumeDetail {
  const now = new Date("2026-04-01T12:00:00Z");
  const chapters = overrides.chapters ?? [makeChapter()];
  return {
    id: "vol-1",
    userId: "test-user-1",
    title: "Crimson Blade Vol. 1",
    readingDirection: "rtl",
    coverPageId: "page-1",
    createdAt: now,
    updatedAt: now,
    chapterCount: chapters.length,
    chapters,
    ...overrides,
  };
}

function makeQuota(overrides: Partial<UserQuotaSummary> = {}): UserQuotaSummary {
  return {
    userId: "test-user-1",
    monthlyCharLimit: 50_000,
    monthlyCharUsed: 12_500,
    monthlyCharRemaining: 37_500,
    monthlyPageLimit: 100,
    monthlyPageUsed: 24,
    monthlyPageRemaining: 76,
    periodStart: new Date("2026-04-01T00:00:00Z"),
    nextResetAt: new Date("2026-05-01T00:00:00Z"),
    hasByokKey: false,
    ...overrides,
  };
}

function renderVoicesScreen(volumeId = "vol-1") {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(() => (
    <QueryClientProvider client={queryClient}>
      <VoicesScreen volumeId={volumeId} />
    </QueryClientProvider>
  ));
}

beforeEach(() => {
  getVolumeMock.mockReset();
  listVoicesMock.mockReset();
  listVolumeCharactersMock.mockReset();
  getMyQuotaMock.mockReset();
  autoCastMock.mockReset();
  assignVoiceMock.mockReset();
  startChapterAudioMock.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("voices helpers", () => {
  it("detects active audio chapters and computes refetch interval", () => {
    expect(hasActiveAudioChapters(undefined)).toBe(false);
    expect(hasActiveAudioChapters([])).toBe(false);
    expect(getVoicesRefetchInterval(undefined)).toBe(false);

    const settledVolume = makeVolume({
      chapters: [
        makeChapter({ id: "ch-idle", audioStatus: "idle" }),
        makeChapter({ id: "ch-ready", audioStatus: "ready" }),
        makeChapter({ id: "ch-failed", audioStatus: "failed" }),
      ],
    });
    expect(hasActiveAudioChapters(settledVolume.chapters)).toBe(false);
    expect(getVoicesRefetchInterval(settledVolume)).toBe(false);

    for (const activeStatus of ["queued", "generating"] as const) {
      const activeVolume = makeVolume({
        chapters: [
          makeChapter({ id: "ch-idle", audioStatus: "idle" }),
          makeChapter({ id: `ch-${activeStatus}`, audioStatus: activeStatus }),
        ],
      });
      expect(hasActiveAudioChapters(activeVolume.chapters)).toBe(true);
      expect(getVoicesRefetchInterval(activeVolume)).toBe(VOICES_POLL_INTERVAL_MS);
    }
  });

  it("returns audio status metadata for all audio statuses", () => {
    expect(getChapterAudioStatusMeta("idle")).toMatchObject({ label: "No audio", pulse: false });
    expect(getChapterAudioStatusMeta("queued")).toMatchObject({
      label: "Audio queued",
      pulse: true,
    });
    expect(getChapterAudioStatusMeta("generating")).toMatchObject({
      label: "Generating",
      pulse: true,
    });
    expect(getChapterAudioStatusMeta("ready")).toMatchObject({
      label: "Audio ready",
      pulse: false,
    });
    expect(getChapterAudioStatusMeta("failed")).toMatchObject({
      label: "Audio failed",
      pulse: false,
    });
  });

  it("calculates clamped quota percentages safely", () => {
    expect(calculateQuotaPercent(0, 50_000)).toBe(0);
    expect(calculateQuotaPercent(12_500, 50_000)).toBe(25);
    expect(calculateQuotaPercent(60_000, 50_000)).toBe(100);
    expect(calculateQuotaPercent(-500, 50_000)).toBe(0);
    expect(calculateQuotaPercent(1000, 0)).toBe(0);
  });

  it("gates audio generation to parsed chapters that are not already active", () => {
    expect(canStartChapterAudio({ status: "parsed", audioStatus: "idle" })).toBe(true);
    expect(canStartChapterAudio({ status: "parsed", audioStatus: "failed" })).toBe(true);
    expect(canStartChapterAudio({ status: "parsed", audioStatus: "ready" })).toBe(true);
    expect(canStartChapterAudio({ status: "parsed", audioStatus: "queued" })).toBe(false);
    expect(canStartChapterAudio({ status: "parsed", audioStatus: "generating" })).toBe(false);
    expect(canStartChapterAudio({ status: "parsing", audioStatus: "idle" })).toBe(false);
  });
});

describe("VoicesScreen", () => {
  it("renders the monthly TTS quota meter with used, limit, remaining, and percentage", async () => {
    getVolumeMock.mockResolvedValue(makeVolume());
    listVoicesMock.mockResolvedValue(SAMPLE_VOICES);
    listVolumeCharactersMock.mockResolvedValue({
      volumeId: "vol-1",
      narratorVoiceId: "voice-george",
      characters: [],
    });
    getMyQuotaMock.mockResolvedValue(
      makeQuota({
        monthlyCharUsed: 12_500,
        monthlyCharLimit: 50_000,
        monthlyCharRemaining: 37_500,
      }),
    );

    renderVoicesScreen();

    expect(await screen.findByText("Crimson Blade Vol. 1")).toBeTruthy();
    expect(screen.getByText("12,500 / 50,000 chars")).toBeTruthy();
    expect(screen.getByText("37,500 remaining")).toBeTruthy();

    const progressbar = screen.getByRole("progressbar", { name: "Monthly TTS characters used" });
    expect(progressbar.getAttribute("aria-valuenow")).toBe("25");
  });

  it("renders the character roster and assigns a voice from the catalog menu", async () => {
    const characters: VolumeCharacterRosterItem[] = [
      {
        id: "char-kenji",
        volumeId: "vol-1",
        name: "Kenji",
        description: "Hot-headed swordsman",
        voiceId: null,
        bubbleCount: 14,
      },
      {
        id: "char-akira",
        volumeId: "vol-1",
        name: "Akira",
        description: "Calm strategist",
        voiceId: "voice-rachel",
        bubbleCount: 9,
      },
    ];

    getVolumeMock.mockResolvedValue(makeVolume());
    listVoicesMock.mockResolvedValue(SAMPLE_VOICES);
    listVolumeCharactersMock.mockResolvedValue({
      volumeId: "vol-1",
      narratorVoiceId: "voice-george",
      characters,
    });
    getMyQuotaMock.mockResolvedValue(makeQuota());
    assignVoiceMock.mockResolvedValue({
      id: "char-kenji",
      volumeId: "vol-1",
      userId: "test-user-1",
      name: "Kenji",
      description: "Hot-headed swordsman",
      voiceId: "voice-adam",
    });

    renderVoicesScreen();

    expect(await screen.findByText("Kenji")).toBeTruthy();
    expect(screen.getByText("14 lines")).toBeTruthy();
    expect(screen.getByText("Hot-headed swordsman")).toBeTruthy();
    expect(screen.getByText("Akira")).toBeTruthy();
    expect(screen.getByText("9 lines")).toBeTruthy();
    expect(screen.getByText("Rachel")).toBeTruthy();

    // Open Kenji's voice selector menu and choose Adam
    const trigger = screen.getByRole("button", { name: "Assign voice for Kenji" });
    fireEvent.click(trigger);
    flush();

    const adamItem = await screen.findByRole("menuitem", { name: /Adam/i });
    fireEvent.click(adamItem);
    flush();

    await waitFor(() => {
      expect(assignVoiceMock).toHaveBeenCalledWith({
        characterId: "char-kenji",
        voiceId: "voice-adam",
      });
    });
  });

  it("triggers Auto-Cast Voices when clicking Auto-Cast Voices button", async () => {
    const characters: VolumeCharacterRosterItem[] = [
      {
        id: "char-1",
        volumeId: "vol-1",
        name: "Hero",
        description: null,
        voiceId: null,
        bubbleCount: 10,
      },
    ];

    getVolumeMock.mockResolvedValue(makeVolume());
    listVoicesMock.mockResolvedValue(SAMPLE_VOICES);
    listVolumeCharactersMock.mockResolvedValue({
      volumeId: "vol-1",
      narratorVoiceId: "voice-george",
      characters,
    });
    getMyQuotaMock.mockResolvedValue(makeQuota());
    autoCastMock.mockResolvedValue({
      volumeId: "vol-1",
      narratorVoiceId: "voice-george",
      updatedCount: 1,
      characters: [{ ...characters[0]!, voiceId: "voice-rachel" }],
    });

    renderVoicesScreen();

    const autoCastBtn = await screen.findByRole("button", { name: "Auto-Cast Voices" });
    fireEvent.click(autoCastBtn);
    flush();

    await waitFor(() => {
      expect(autoCastMock).toHaveBeenCalledWith({
        volumeId: "vol-1",
        overwrite: false,
      });
    });

    expect(await screen.findByText("Assigned a voice to 1 character.")).toBeTruthy();
  });

  it("renders chapter audio statuses, error messages, live polling badge, and triggers audio generation", async () => {
    const volume = makeVolume({
      chapters: [
        makeChapter({
          id: "ch-idle",
          chapterNumber: 1,
          title: "Quiet Dawn",
          status: "parsed",
          audioStatus: "idle",
        }),
        makeChapter({
          id: "ch-gen",
          chapterNumber: 2,
          title: "Thunder Clash",
          status: "parsed",
          audioStatus: "generating",
        }),
        makeChapter({
          id: "ch-fail",
          chapterNumber: 3,
          title: "Broken Echo",
          status: "parsed",
          audioStatus: "failed",
          audioErrorMessage: "ElevenLabs rate limit exceeded",
        }),
        makeChapter({
          id: "ch-unparsed",
          chapterNumber: 4,
          title: "Still Parsing",
          status: "parsing",
          audioStatus: "idle",
        }),
      ],
    });

    getVolumeMock.mockResolvedValue(volume);
    listVoicesMock.mockResolvedValue(SAMPLE_VOICES);
    listVolumeCharactersMock.mockResolvedValue({
      volumeId: "vol-1",
      narratorVoiceId: "voice-george",
      characters: [],
    });
    getMyQuotaMock.mockResolvedValue(makeQuota());
    startChapterAudioMock.mockResolvedValue({
      chapterId: "ch-idle",
      audioStatus: "queued",
      workflowInstanceId: "wf-audio-1",
      estimatedUncachedChars: 1200,
    });

    renderVoicesScreen();

    expect(await screen.findByText("Quiet Dawn")).toBeTruthy();
    expect(screen.getByText("Live audio status updating")).toBeTruthy();
    expect(screen.getAllByText("No audio")).toHaveLength(2);
    expect(screen.getByText("Generating")).toBeTruthy();
    expect(screen.getByText("Audio failed")).toBeTruthy();
    expect(screen.getByText("ElevenLabs rate limit exceeded")).toBeTruthy();
    expect(screen.getByText("Parse chapter first")).toBeTruthy();

    // Trigger Generate Audio on chapter 1
    const generateBtn = screen.getByRole("button", { name: "Generate Audio for chapter 1" });
    fireEvent.click(generateBtn);
    flush();

    await waitFor(() => {
      expect(startChapterAudioMock).toHaveBeenCalledWith({ chapterId: "ch-idle" });
    });

    // Trigger Retry Audio on failed chapter 3
    startChapterAudioMock.mockResolvedValue({
      chapterId: "ch-fail",
      audioStatus: "queued",
      workflowInstanceId: "wf-audio-2",
      estimatedUncachedChars: 800,
    });

    const retryBtn = screen.getByRole("button", { name: "Retry Audio for chapter 3" });
    fireEvent.click(retryBtn);
    flush();

    await waitFor(() => {
      expect(startChapterAudioMock).toHaveBeenCalledWith({ chapterId: "ch-fail" });
    });

    // Open Reader links render only for parsed chapters (ch-idle, ch-gen, ch-fail), not ch-unparsed
    const readerLinks = screen.getAllByRole("link", { name: "Open Reader" });
    expect(readerLinks).toHaveLength(3);
    expect(readerLinks.map((link) => link.getAttribute("href"))).toEqual([
      "/reader/ch-idle",
      "/reader/ch-gen",
      "/reader/ch-fail",
    ]);
  });

  it("renders Open Reader links only for parsed chapters and highlights audio-ready chapters", async () => {
    const volume = makeVolume({
      chapters: [
        makeChapter({
          id: "ch-ready",
          chapterNumber: 1,
          title: "Ready for Playback",
          status: "parsed",
          audioStatus: "ready",
        }),
        makeChapter({
          id: "ch-parsed-idle",
          chapterNumber: 2,
          title: "Parsed Without Audio",
          status: "parsed",
          audioStatus: "idle",
        }),
        makeChapter({
          id: "ch-uploading",
          chapterNumber: 3,
          title: "Uploading Chapter",
          status: "uploading",
          audioStatus: "idle",
        }),
        makeChapter({
          id: "ch-failed-parse",
          chapterNumber: 4,
          title: "Failed Parse",
          status: "failed",
          audioStatus: "idle",
        }),
      ],
    });

    getVolumeMock.mockResolvedValue(volume);
    listVoicesMock.mockResolvedValue(SAMPLE_VOICES);
    listVolumeCharactersMock.mockResolvedValue({
      volumeId: "vol-1",
      narratorVoiceId: "voice-george",
      characters: [],
    });
    getMyQuotaMock.mockResolvedValue(makeQuota());

    renderVoicesScreen();

    expect(await screen.findByText("Ready for Playback")).toBeTruthy();

    const readerLinks = screen.getAllByRole("link", { name: "Open Reader" });
    expect(readerLinks).toHaveLength(2);

    expect(readerLinks[0]?.getAttribute("href")).toBe("/reader/ch-ready");
    expect(readerLinks[0]?.getAttribute("data-audio-ready")).toBe("true");
    expect(readerLinks[0]?.className).toContain("bg-accent");

    expect(readerLinks[1]?.getAttribute("href")).toBe("/reader/ch-parsed-idle");
    expect(readerLinks[1]?.getAttribute("data-audio-ready")).toBeNull();
    expect(readerLinks[1]?.className).toContain("bg-surface-elevated");
  });
});
