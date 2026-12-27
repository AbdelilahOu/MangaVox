import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { QueryClient, QueryClientProvider } from "@tanstack/solid-query";
import { flush } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  clampAndSnapSpeed,
  findActiveWordIndex,
  flattenChapterBubbles,
  formatCompactSpeed,
  formatSpeedLabel,
  getEmotionBadgeMeta,
  normalizedBoxToSvgRect,
  PLAYBACK_SPEEDS,
  ReaderScreen,
  resolveDirectionStep,
  SPEED_TICKS,
  type AudioTiming,
  type ChapterPlaybackManifest,
  type PlaybackBubble,
  type PlaybackPage,
} from "./index";

const getChapterPlaybackManifestMock =
  vi.fn<(input: { chapterId: string }) => Promise<ChapterPlaybackManifest>>();
const updateVolumeReadingDirectionMock = vi.fn<
  (input: { volumeId: string; readingDirection: "rtl" | "ltr" }) => Promise<{
    id: string;
    title: string;
    readingDirection: "rtl" | "ltr";
  }>
>();
const retryPageParseMock = vi.fn<
  (input: { pageId: string }) => Promise<{
    pageId: string;
    chapterId: string;
    status: "parsing";
    workflowInstanceId: string;
  }>
>();
const retryBubbleAudioMock = vi.fn<
  (input: { speechBubbleId: string }) => Promise<{
    speechBubbleId: string;
    chapterId: string;
    status: "pending";
    workflowInstanceId: string;
  }>
>();

vi.mock("~/utils/orpc", () => ({
  orpc: {
    playback: {
      getChapterPlaybackManifest: {
        queryKey: (opts?: { input?: { chapterId: string } }) => [
          "playback",
          "getChapterPlaybackManifest",
          opts?.input?.chapterId,
        ],
        queryOptions: (opts: { input: { chapterId: string } }) => ({
          queryKey: ["playback", "getChapterPlaybackManifest", opts.input.chapterId],
          queryFn: () => getChapterPlaybackManifestMock(opts.input),
        }),
      },
      updateVolumeReadingDirection: {
        mutationOptions: () => ({
          mutationFn: (input: { volumeId: string; readingDirection: "rtl" | "ltr" }) =>
            updateVolumeReadingDirectionMock(input),
        }),
      },
    },
    analysis: {
      retryPageParse: {
        mutationOptions: () => ({
          mutationFn: (input: { pageId: string }) => retryPageParseMock(input),
        }),
      },
    },
    tts: {
      retryBubbleAudio: {
        mutationOptions: () => ({
          mutationFn: (input: { speechBubbleId: string }) => retryBubbleAudioMock(input),
        }),
      },
    },
  },
}));

function makeBubble(overrides: Partial<PlaybackBubble> = {}): PlaybackBubble {
  return {
    id: "bubble-1",
    panelId: "panel-1",
    pageId: "page-1",
    orderIndex: 0,
    box: { x: 100, y: 120, w: 240, h: 160 },
    text: "Watch out behind you!",
    speakerName: "Kenji",
    characterId: "char-kenji",
    emotion: "angry",
    isNarration: false,
    audio: {
      status: "ready",
      audioAssetId: "asset-1",
      audioUrl: "/api/media/audio/asset-1",
      timingUrl: "/api/media/audio/asset-1/timing",
      durationMs: 1400,
      errorMessage: null,
    },
    ...overrides,
  };
}

function makeManifest(overrides: Partial<ChapterPlaybackManifest> = {}): ChapterPlaybackManifest {
  const page1: PlaybackPage = {
    id: "page-1",
    pageNumber: 1,
    imageUrl: "/api/media/pages/page-1",
    width: 1000,
    height: 1400,
    status: "parsed",
    errorMessage: null,
    panels: [
      {
        id: "panel-1",
        orderIndex: 0,
        box: { x: 40, y: 40, w: 920, h: 420 },
        bubbles: [
          makeBubble({
            id: "bubble-1",
            panelId: "panel-1",
            pageId: "page-1",
            orderIndex: 0,
            box: { x: 600, y: 80, w: 260, h: 140 },
            text: "Watch out behind you!",
            speakerName: "Kenji",
            emotion: "angry",
          }),
          makeBubble({
            id: "bubble-2",
            panelId: "panel-1",
            pageId: "page-1",
            orderIndex: 1,
            box: { x: 120, y: 100, w: 280, h: 150 },
            text: "I already saw them coming.",
            speakerName: "Akira",
            characterId: "char-akira",
            emotion: "calm",
            audio: {
              status: "ready",
              audioAssetId: "asset-2",
              audioUrl: "/api/media/audio/asset-2",
              timingUrl: "/api/media/audio/asset-2/timing",
              durationMs: 1200,
              errorMessage: null,
            },
          }),
        ],
      },
    ],
  };

  const page2: PlaybackPage = {
    id: "page-2",
    pageNumber: 2,
    imageUrl: "/api/media/pages/page-2",
    width: 1000,
    height: 1400,
    status: "parsed",
    errorMessage: null,
    panels: [
      {
        id: "panel-2",
        orderIndex: 0,
        box: { x: 50, y: 50, w: 900, h: 400 },
        bubbles: [
          makeBubble({
            id: "bubble-3",
            panelId: "panel-2",
            pageId: "page-2",
            orderIndex: 0,
            box: { x: 500, y: 120, w: 300, h: 120 },
            text: "The blade flashed in the moonlight.",
            speakerName: null,
            characterId: null,
            emotion: null,
            isNarration: true,
            audio: {
              status: "ready",
              audioAssetId: "asset-3",
              audioUrl: "/api/media/audio/asset-3",
              timingUrl: null,
              durationMs: 1800,
              errorMessage: null,
            },
          }),
        ],
      },
    ],
  };

  return {
    volume: {
      id: "vol-1",
      title: "Crimson Blade Vol. 1",
      readingDirection: "rtl",
    },
    chapter: {
      id: "ch-1",
      title: "First Strike",
      chapterNumber: 1,
      status: "parsed",
      audioStatus: "ready",
      pageCount: 2,
      errorMessage: null,
      audioErrorMessage: null,
    },
    pages: [page1, page2],
    ...overrides,
  };
}

function renderReaderScreen(chapterId = "ch-1") {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(() => (
    <QueryClientProvider client={queryClient}>
      <ReaderScreen chapterId={chapterId} />
    </QueryClientProvider>
  ));
}

const originalFetch = globalThis.fetch;

beforeEach(() => {
  getChapterPlaybackManifestMock.mockReset();
  updateVolumeReadingDirectionMock.mockReset();
  retryPageParseMock.mockReset();
  retryBubbleAudioMock.mockReset();

  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});

  globalThis.fetch = vi.fn(async () => {
    const payload: AudioTiming = {
      durationMs: 1400,
      wordTimings: [
        { word: "Watch", startMs: 0, endMs: 300 },
        { word: "out", startMs: 300, endMs: 550 },
        { word: "behind", startMs: 600, endMs: 1000 },
        { word: "you!", startMs: 1000, endMs: 1400 },
      ],
    };
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as unknown as typeof fetch;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  globalThis.fetch = originalFetch;
});

describe("reader helpers", () => {
  it("flattens chapter pages, panels, and bubbles into an indexed queue", () => {
    const queue = flattenChapterBubbles(makeManifest());
    expect(queue).toHaveLength(3);

    expect(queue[0]).toMatchObject({
      index: 0,
      pageIndex: 0,
      pageNumber: 1,
      panelIndex: 0,
      bubbleIndex: 0,
    });
    expect(queue[0]?.bubble.id).toBe("bubble-1");

    expect(queue[1]).toMatchObject({
      index: 1,
      pageIndex: 0,
      pageNumber: 1,
      panelIndex: 0,
      bubbleIndex: 1,
    });
    expect(queue[1]?.bubble.id).toBe("bubble-2");

    expect(queue[2]).toMatchObject({
      index: 2,
      pageIndex: 1,
      pageNumber: 2,
      panelIndex: 0,
      bubbleIndex: 0,
    });
    expect(queue[2]?.bubble.id).toBe("bubble-3");
  });

  it("clamps normalized boxes into SVG viewBox 0..1000 coordinates", () => {
    expect(normalizedBoxToSvgRect({ x: 100, y: 200, w: 300, h: 150 })).toEqual({
      x: 100,
      y: 200,
      width: 300,
      height: 150,
    });

    expect(normalizedBoxToSvgRect({ x: -20, y: 950, w: 1200, h: 200 })).toEqual({
      x: 0,
      y: 950,
      width: 1000,
      height: 50,
    });
  });

  it("finds active word index from ElevenLabs wordTimings", () => {
    const timings = [
      { word: "Watch", startMs: 0, endMs: 300 },
      { word: "out", startMs: 300, endMs: 550 },
      { word: "behind", startMs: 600, endMs: 1000 },
    ];

    expect(findActiveWordIndex([], 100)).toBe(-1);
    expect(findActiveWordIndex(timings, -10)).toBe(-1);
    expect(findActiveWordIndex(timings, 0)).toBe(0);
    expect(findActiveWordIndex(timings, 150)).toBe(0);
    expect(findActiveWordIndex(timings, 300)).toBe(1);
    expect(findActiveWordIndex(timings, 575)).toBe(-1);
    expect(findActiveWordIndex(timings, 1000)).toBe(2);
    expect(findActiveWordIndex(timings, 1001)).toBe(-1);
  });

  it("maps ArrowLeft/ArrowRight respecting RTL vs LTR reading direction", () => {
    expect(resolveDirectionStep("ArrowLeft", "rtl")).toBe(1);
    expect(resolveDirectionStep("ArrowRight", "rtl")).toBe(-1);

    expect(resolveDirectionStep("ArrowRight", "ltr")).toBe(1);
    expect(resolveDirectionStep("ArrowLeft", "ltr")).toBe(-1);

    expect(resolveDirectionStep("ArrowUp", "rtl")).toBe(0);
    expect(PLAYBACK_SPEEDS).toEqual([0.75, 1, 1.25, 1.5]);
  });

  it("returns emotion and narration badge metadata", () => {
    expect(getEmotionBadgeMeta(null, true).label).toBe("Narration");
    expect(getEmotionBadgeMeta("angry", false).label).toBe("Angry");
    expect(getEmotionBadgeMeta("excited", false).label).toBe("Excited");
    expect(getEmotionBadgeMeta("calm", false).label).toBe("Calm");
    expect(getEmotionBadgeMeta(null, false).label).toBe("Neutral");
  });
});

describe("ReaderScreen", () => {
  it("renders SVG overlays, highlights the active bubble, and scrubs on bubble click", async () => {
    getChapterPlaybackManifestMock.mockResolvedValue(makeManifest());

    renderReaderScreen();

    expect(await screen.findByText(/Crimson Blade Vol\. 1/)).toBeTruthy();

    // Navigation links to Library & Voice Casting
    const libraryLink = screen.getByRole("link", { name: /Back to Library/i });
    expect(libraryLink.getAttribute("href")).toBe("/dashboard");
    const voicesLink = screen.getByRole("link", { name: /Voice Casting/i });
    expect(voicesLink.getAttribute("href")).toBe("/volumes/vol-1/voices");

    // SVG overlay with 0..1000 viewBox and bubble hit targets
    const svg = screen.getByLabelText("Page 1 speech bubble overlays");
    expect(svg.getAttribute("viewBox")).toBe("0 0 1000 1000");

    const bubble1Rect = svg.querySelector('[data-bubble-id="bubble-1"]');
    const bubble2Rect = svg.querySelector('[data-bubble-id="bubble-2"]');
    expect(bubble1Rect?.getAttribute("data-active")).toBe("true");
    expect(bubble2Rect?.getAttribute("data-active")).toBe("false");

    // Active caption & emotion badge for bubble 1
    expect(screen.getAllByText("Kenji").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Angry").length).toBeGreaterThan(0);

    // Clicking bubble 2 on the SVG scrubs directly to bubble 2
    fireEvent.click(bubble2Rect!);
    flush();

    await waitFor(() => {
      expect(bubble2Rect?.getAttribute("data-active")).toBe("true");
      expect(bubble1Rect?.getAttribute("data-active")).toBe("false");
    });

    expect(screen.getAllByText("Akira").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Calm").length).toBeGreaterThan(0);
  });

  it("highlights the active spoken word from timing JSON on audio timeupdate", async () => {
    getChapterPlaybackManifestMock.mockResolvedValue(makeManifest());

    const { container } = renderReaderScreen();
    expect(await screen.findByText(/Crimson Blade Vol\. 1/)).toBeTruthy();

    // Wait for word timings to render in the caption strip
    await waitFor(() => {
      const caption = screen.getByTestId("active-caption");
      expect(caption.querySelectorAll("[data-active-word]").length).toBe(4);
    });

    const audio = container.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(audio, "currentTime", {
      configurable: true,
      value: 0.75, // 750ms -> "behind" (600..1000ms)
    });
    fireEvent.timeUpdate(audio);
    flush();

    await waitFor(() => {
      const activeWord = screen
        .getByTestId("active-caption")
        .querySelector('[data-active-word="true"]');
      expect(activeWord?.textContent).toBe("behind");
    });
  });

  it("updates playback speed via the speed sheet and updates audio playbackRate", async () => {
    getChapterPlaybackManifestMock.mockResolvedValue(makeManifest());

    const { container } = renderReaderScreen();
    expect(await screen.findByText(/Crimson Blade Vol\. 1/)).toBeTruthy();

    const speedTrigger = screen.getByRole("button", { name: "Playback speed" });
    expect(speedTrigger.textContent).toContain("1x");

    fireEvent.click(speedTrigger);
    flush();

    expect(await screen.findByRole("dialog", { name: "Playback speed" })).toBeTruthy();

    const fasterOption = screen.getByRole("button", { name: "1.5x" });
    fireEvent.click(fasterOption);
    flush();

    await waitFor(() => {
      expect(speedTrigger.textContent).toContain("1.5x");
      const audio = container.querySelector("audio") as HTMLAudioElement;
      expect(audio.playbackRate).toBe(1.5);
    });
  });

  it("persists RTL/LTR reading direction toggle via playback.updateVolumeReadingDirection", async () => {
    getChapterPlaybackManifestMock.mockResolvedValue(makeManifest());
    updateVolumeReadingDirectionMock.mockResolvedValue({
      id: "vol-1",
      title: "Crimson Blade Vol. 1",
      readingDirection: "ltr",
    });

    renderReaderScreen();
    expect(await screen.findByText(/Crimson Blade Vol\. 1/)).toBeTruthy();

    const directionBtn = screen.getByRole("button", { name: "Toggle reading direction" });
    expect(directionBtn.textContent).toBe("RTL");

    fireEvent.click(directionBtn);
    flush();

    await waitFor(() => {
      expect(updateVolumeReadingDirectionMock).toHaveBeenCalledWith({
        volumeId: "vol-1",
        readingDirection: "ltr",
      });
    });
  });

  it("renders failed page retry button and failed bubble retry button and invokes mutations", async () => {
    const manifest = makeManifest({
      pages: [
        {
          id: "page-fail",
          pageNumber: 1,
          imageUrl: "/api/media/pages/page-fail",
          width: 1000,
          height: 1400,
          status: "failed",
          errorMessage: "Vision model timed out",
          panels: [
            {
              id: "panel-1",
              orderIndex: 0,
              box: { x: 40, y: 40, w: 920, h: 420 },
              bubbles: [
                makeBubble({
                  id: "bubble-fail",
                  panelId: "panel-1",
                  pageId: "page-fail",
                  text: "Audio failed on this line.",
                  audio: {
                    status: "failed",
                    audioAssetId: null,
                    audioUrl: null,
                    timingUrl: null,
                    durationMs: null,
                    errorMessage: "ElevenLabs quota exceeded",
                  },
                }),
              ],
            },
          ],
        },
      ],
    });

    getChapterPlaybackManifestMock.mockResolvedValue(manifest);
    retryPageParseMock.mockResolvedValue({
      pageId: "page-fail",
      chapterId: "ch-1",
      status: "parsing",
      workflowInstanceId: "wf-page-retry",
    });
    retryBubbleAudioMock.mockResolvedValue({
      speechBubbleId: "bubble-fail",
      chapterId: "ch-1",
      status: "pending",
      workflowInstanceId: "wf-bubble-retry",
    });

    renderReaderScreen();

    expect(await screen.findByText("Page 1 vision parse failed")).toBeTruthy();
    expect(screen.getByText("Vision model timed out")).toBeTruthy();

    const retryPageBtn = screen.getByRole("button", { name: "Retry Page Parse" });
    fireEvent.click(retryPageBtn);
    flush();

    await waitFor(() => {
      expect(retryPageParseMock).toHaveBeenCalledWith({ pageId: "page-fail" });
    });

    const retryBubbleBtn = screen.getByRole("button", {
      name: "Retry Audio for bubble bubble-fail",
    });
    fireEvent.click(retryBubbleBtn);
    flush();

    await waitFor(() => {
      expect(retryBubbleAudioMock).toHaveBeenCalledWith({ speechBubbleId: "bubble-fail" });
    });
  });

  it("auto-advances across bubbles and pages when audio ends and supports RTL keyboard navigation", async () => {
    getChapterPlaybackManifestMock.mockResolvedValue(makeManifest());

    const { container } = renderReaderScreen();
    expect(await screen.findByText(/Crimson Blade Vol\. 1/)).toBeTruthy();

    // Press ArrowLeft in RTL mode -> advances from bubble-1 to bubble-2
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    flush();

    await waitFor(() => {
      const svg = screen.getByLabelText("Page 1 speech bubble overlays");
      expect(svg.querySelector('[data-bubble-id="bubble-2"]')?.getAttribute("data-active")).toBe(
        "true",
      );
    });

    // Trigger audio ended on bubble-2 -> auto-advances to page 2, bubble-3 (Narrator)
    const audio = container.querySelector("audio") as HTMLAudioElement;
    fireEvent.ended(audio);
    flush();

    await waitFor(() => {
      const svgPage2 = screen.getByLabelText("Page 2 speech bubble overlays");
      expect(
        svgPage2.querySelector('[data-bubble-id="bubble-3"]')?.getAttribute("data-active"),
      ).toBe("true");
      expect(screen.getAllByText("Narrator").length).toBeGreaterThan(0);
    });
  });

  it("ReaderMenu (snippets/130): opens/closes, stays inert when collapsed, keeps readout anchored, and restores focus on Escape", async () => {
    getChapterPlaybackManifestMock.mockResolvedValue(makeManifest());

    renderReaderScreen();
    expect(await screen.findByText(/Crimson Blade Vol\. 1/)).toBeTruthy();

    const trigger = screen.getByRole("button", { name: "Reader quick actions" });
    const menu = screen.getByTestId("reader-quick-actions-menu");
    const readout = screen.getByTestId("reader-page-readout");

    // Anchored bottom-center readout is visible and non-interactive
    expect(readout.textContent).toBe("Page 1 of 2 · Bubble 1 of 3");
    expect(readout.className).toContain("pointer-events-none");

    // Collapsed menu must be aria-hidden, pointer-events-none, and children unfocusable
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(menu.getAttribute("aria-hidden")).toBe("true");
    expect(menu.getAttribute("data-state")).toBe("closed");
    expect(menu.className).toContain("pointer-events-none");

    const collapsedControls = menu.querySelectorAll("button, a");
    expect(collapsedControls.length).toBeGreaterThanOrEqual(6);
    for (const control of collapsedControls) {
      expect(control.getAttribute("tabindex")).toBe("-1");
    }

    // Open menu
    fireEvent.click(trigger);
    flush();

    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(menu.getAttribute("aria-hidden")).toBe("false");
    expect(menu.getAttribute("data-state")).toBe("open");
    expect(menu.className).toContain("pointer-events-auto");
    expect(readout.textContent).toBe("Page 1 of 2 · Bubble 1 of 3");

    for (const control of menu.querySelectorAll("button, a")) {
      expect(control.getAttribute("tabindex")).toBe("0");
    }

    // Escape closes the menu and restores focus to the trigger button
    fireEvent.keyDown(window, { key: "Escape" });
    flush();

    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(menu.getAttribute("aria-hidden")).toBe("true");
    expect(document.activeElement).toBe(trigger);

    // Clicking backdrop dismisses an open menu
    fireEvent.click(trigger);
    flush();
    expect(menu.getAttribute("data-state")).toBe("open");

    fireEvent.click(screen.getByTestId("reader-menu-backdrop"));
    flush();
    expect(menu.getAttribute("data-state")).toBe("closed");
  });

  it("SpeedSheet (shots/0606) — Touch/Pointer drag: previews live, commits snapped 0.05x on release, and restores on pointerCancel or Escape", async () => {
    getChapterPlaybackManifestMock.mockResolvedValue(makeManifest());

    const { container } = renderReaderScreen();
    expect(await screen.findByText(/Crimson Blade Vol\. 1/)).toBeTruthy();

    const audio = container.querySelector("audio") as HTMLAudioElement;
    const speedTrigger = screen.getByRole("button", { name: "Playback speed" });

    // Open speed sheet
    fireEvent.click(speedTrigger);
    flush();

    const slider = await screen.findByTestId("speed-ruler-slider");
    const readout = screen.getByTestId("speed-sheet-readout");
    expect(readout.textContent).toBe("1.00x");
    expect(readout.getAttribute("data-modified")).toBe("false");

    // Drag left by 52px -> speed increases from 1.00 by ~0.108 -> preview 1.11x (not yet committed)
    fireEvent(
      slider,
      new PointerEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        clientX: 200,
      }),
    );
    fireEvent(
      slider,
      new PointerEvent("pointermove", {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        clientX: 148,
      }),
    );
    flush();

    expect(readout.textContent).toBe("1.11x");
    expect(readout.getAttribute("data-modified")).toBe("true");
    expect(readout.className).toContain("text-bubble");
    expect(audio.playbackRate).toBe(1);

    // Release snaps to nearest 0.05x (1.10x) and commits to audio
    fireEvent(
      slider,
      new PointerEvent("pointerup", {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        clientX: 148,
      }),
    );
    flush();

    await waitFor(() => {
      expect(readout.textContent).toBe("1.10x");
      expect(audio.playbackRate).toBe(1.1);
    });

    // Pointer cancel restores startingSpeed (1.00x)
    fireEvent(
      slider,
      new PointerEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        pointerId: 2,
        clientX: 200,
      }),
    );
    fireEvent(
      slider,
      new PointerEvent("pointermove", {
        bubbles: true,
        cancelable: true,
        pointerId: 2,
        clientX: 100,
      }),
    );
    flush();
    expect(readout.textContent).toBe("1.31x");

    fireEvent(
      slider,
      new PointerEvent("pointercancel", { bubbles: true, cancelable: true, pointerId: 2 }),
    );
    flush();

    await waitFor(() => {
      expect(readout.textContent).toBe("1.00x");
      expect(audio.playbackRate).toBe(1);
    });

    // Change speed then press Escape -> restores startingSpeed, closes sheet, returns focus to opener
    fireEvent.click(screen.getByRole("button", { name: "1.25x" }));
    flush();
    expect(audio.playbackRate).toBe(1.25);

    fireEvent.keyDown(window, { key: "Escape" });
    flush();

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Playback speed" })).toBeNull();
      expect(audio.playbackRate).toBe(1);
      expect(document.activeElement).toBe(speedTrigger);
    });
  });

  it("SpeedSheet — Keyboard & presets: supports Arrow keys, Home/End, +/- steppers, and preset pills", async () => {
    getChapterPlaybackManifestMock.mockResolvedValue(makeManifest());

    const { container } = renderReaderScreen();
    expect(await screen.findByText(/Crimson Blade Vol\. 1/)).toBeTruthy();

    const audio = container.querySelector("audio") as HTMLAudioElement;
    const speedTrigger = screen.getByRole("button", { name: "Playback speed" });

    fireEvent.click(speedTrigger);
    flush();

    const slider = await screen.findByRole("slider", { name: "Playback speed" });
    expect(slider.getAttribute("aria-valuemin")).toBe("0.75");
    expect(slider.getAttribute("aria-valuemax")).toBe("1.5");
    expect(slider.getAttribute("aria-valuenow")).toBe("1");
    expect(SPEED_TICKS).toHaveLength(16);

    // ArrowRight (+0.05) -> 1.05x
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    flush();
    expect(slider.getAttribute("aria-valuenow")).toBe("1.05");
    expect(audio.playbackRate).toBe(1.05);

    // ArrowLeft (-0.05) -> 1.00x
    fireEvent.keyDown(slider, { key: "ArrowLeft" });
    flush();
    expect(slider.getAttribute("aria-valuenow")).toBe("1");
    expect(audio.playbackRate).toBe(1);

    // Home -> 0.75x
    fireEvent.keyDown(slider, { key: "Home" });
    flush();
    expect(slider.getAttribute("aria-valuenow")).toBe("0.75");
    expect(audio.playbackRate).toBe(0.75);

    // End -> 1.50x
    fireEvent.keyDown(slider, { key: "End" });
    flush();
    expect(slider.getAttribute("aria-valuenow")).toBe("1.5");
    expect(audio.playbackRate).toBe(1.5);

    // Stepper buttons (- / +)
    const decreaseBtn = screen.getByRole("button", { name: "Decrease playback speed" });
    const increaseBtn = screen.getByRole("button", { name: "Increase playback speed" });
    expect(increaseBtn.hasAttribute("disabled")).toBe(true);

    fireEvent.click(decreaseBtn);
    flush();
    expect(slider.getAttribute("aria-valuenow")).toBe("1.45");
    expect(audio.playbackRate).toBe(1.45);

    fireEvent.click(increaseBtn);
    flush();
    expect(slider.getAttribute("aria-valuenow")).toBe("1.5");

    // Quick-snap preset pill 1.25x
    fireEvent.click(screen.getByRole("button", { name: "1.25x" }));
    flush();
    expect(slider.getAttribute("aria-valuenow")).toBe("1.25");
    expect(audio.playbackRate).toBe(1.25);

    // Helper sanity checks
    expect(clampAndSnapSpeed(1.13)).toBe(1.15);
    expect(formatSpeedLabel(1)).toBe("1.00x");
    expect(formatCompactSpeed(1.25)).toBe("1.25x");
  });

  it("Reduced motion: sets data-reduced-motion='true' on menu and speed sheet while committing state cleanly", async () => {
    const matchMediaSpy = vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({
          matches: query === "(prefers-reduced-motion: reduce)",
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        }) as unknown as MediaQueryList,
    );

    getChapterPlaybackManifestMock.mockResolvedValue(makeManifest());

    const { container } = renderReaderScreen();
    expect(await screen.findByText(/Crimson Blade Vol\. 1/)).toBeTruthy();

    const menu = screen.getByTestId("reader-quick-actions-menu");
    expect(menu.getAttribute("data-reduced-motion")).toBe("true");

    // Row inline CSS vars disable travel & stagger delays under reduced motion
    const row0 = menu.querySelector('[data-row-index="0"]') as HTMLElement;
    expect(row0.style.getPropertyValue("--mv-row-offset-y")).toBe("0px");
    expect(row0.style.getPropertyValue("--mv-row-open-delay")).toBe("0ms");

    // Open menu -> open speed sheet from Row 2
    fireEvent.click(screen.getByRole("button", { name: "Reader quick actions" }));
    flush();

    const speedMenuBtn = menu.querySelector('[data-row-index="2"] button') as HTMLButtonElement;
    fireEvent.click(speedMenuBtn);
    flush();

    const dialog = await screen.findByTestId("speed-sheet-dialog");
    const track = screen.getByTestId("speed-ruler-track");
    expect(dialog.getAttribute("data-reduced-motion")).toBe("true");
    expect(track.getAttribute("data-reduced-motion")).toBe("true");

    // State still commits cleanly under reduced motion
    fireEvent.click(screen.getByRole("button", { name: "1.25x" }));
    flush();

    const audio = container.querySelector("audio") as HTMLAudioElement;
    expect(audio.playbackRate).toBe(1.25);

    matchMediaSpy.mockRestore();
  });
});
