import { cleanup, fireEvent, render, screen, waitFor, within } from "@solidjs/testing-library";
import { QueryClient, QueryClientProvider } from "@tanstack/solid-query";
import { flush } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  buildCoverMediaUrl,
  formatChapterCount,
  formatPageCount,
  getChapterStatusMeta,
  getLibraryRefetchInterval,
  hasActiveProcessingChapters,
  LIBRARY_POLL_INTERVAL_MS,
  LibraryScreen,
  type LibraryChapter,
  type LibraryVolume,
} from "./index";

const listVolumesMock = vi.fn<() => Promise<LibraryVolume[]>>();
const deleteVolumeMock =
  vi.fn<
    (input: {
      volumeId: string;
    }) => Promise<{ deleted: true; volumeId: string; deletedObjectCount: number }>
  >();
const deleteChapterMock =
  vi.fn<
    (input: {
      chapterId: string;
    }) => Promise<{ deleted: true; chapterId: string; deletedObjectCount: number }>
  >();
const retryChapterParseMock =
  vi.fn<(input: { chapterId: string }) => Promise<{ chapterId: string; status: "queued" }>>();

vi.mock("~/utils/orpc", () => ({
  orpc: {
    volumes: {
      listVolumes: {
        queryKey: () => ["volumes", "listVolumes"],
        queryOptions: () => ({
          queryKey: ["volumes", "listVolumes"],
          queryFn: () => listVolumesMock(),
        }),
      },
      deleteVolume: {
        mutationOptions: () => ({
          mutationFn: (input: { volumeId: string }) => deleteVolumeMock(input),
        }),
      },
      deleteChapter: {
        mutationOptions: () => ({
          mutationFn: (input: { chapterId: string }) => deleteChapterMock(input),
        }),
      },
    },
    analysis: {
      retryChapterParse: {
        mutationOptions: () => ({
          mutationFn: (input: { chapterId: string }) => retryChapterParseMock(input),
        }),
      },
    },
  },
}));

function makeChapter(overrides: Partial<LibraryChapter> = {}): LibraryChapter {
  const now = new Date("2026-04-01T12:00:00Z");
  return {
    id: "ch-1",
    volumeId: "vol-1",
    userId: "test-user-1",
    title: "Romance Dawn",
    chapterNumber: 1,
    status: "parsed",
    pageCount: 24,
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

function makeVolume(overrides: Partial<LibraryVolume> = {}): LibraryVolume {
  const now = new Date("2026-04-01T12:00:00Z");
  const chapters = overrides.chapters ?? [makeChapter()];
  return {
    id: "vol-1",
    userId: "test-user-1",
    title: "Sample Manga Vol. 1",
    readingDirection: "rtl",
    coverPageId: "page-cover-1",
    createdAt: now,
    updatedAt: now,
    chapterCount: chapters.length,
    chapters,
    ...overrides,
  };
}

function renderLibrary() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
      mutations: {
        retry: false,
      },
    },
  });

  return render(() => (
    <QueryClientProvider client={queryClient}>
      <LibraryScreen />
    </QueryClientProvider>
  ));
}

beforeEach(() => {
  listVolumesMock.mockReset();
  deleteVolumeMock.mockReset();
  deleteChapterMock.mockReset();
  retryChapterParseMock.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("library helpers", () => {
  it("detects active processing chapters and computes polling interval", () => {
    expect(hasActiveProcessingChapters(undefined)).toBe(false);
    expect(hasActiveProcessingChapters([])).toBe(false);

    const settledVolumes = [
      makeVolume({
        chapters: [
          makeChapter({ id: "ch-parsed", status: "parsed" }),
          makeChapter({ id: "ch-failed", status: "failed", errorMessage: "Timeout" }),
        ],
      }),
    ];
    expect(hasActiveProcessingChapters(settledVolumes)).toBe(false);
    expect(getLibraryRefetchInterval(settledVolumes)).toBe(false);

    for (const activeStatus of ["uploading", "queued", "parsing"] as const) {
      const activeVolumes = [
        makeVolume({
          chapters: [
            makeChapter({ id: "ch-parsed", status: "parsed" }),
            makeChapter({ id: `ch-${activeStatus}`, status: activeStatus }),
          ],
        }),
      ];
      expect(hasActiveProcessingChapters(activeVolumes)).toBe(true);
      expect(getLibraryRefetchInterval(activeVolumes)).toBe(LIBRARY_POLL_INTERVAL_MS);
    }
  });

  it("returns status metadata for all chapter statuses", () => {
    expect(getChapterStatusMeta("uploading")).toMatchObject({ label: "Uploading", pulse: true });
    expect(getChapterStatusMeta("queued")).toMatchObject({ label: "Queued", pulse: true });
    expect(getChapterStatusMeta("parsing")).toMatchObject({ label: "Parsing", pulse: true });
    expect(getChapterStatusMeta("parsed")).toMatchObject({ label: "Parsed", pulse: false });
    expect(getChapterStatusMeta("failed")).toMatchObject({ label: "Failed", pulse: false });
  });

  it("builds private cover URLs and formats counts", () => {
    expect(buildCoverMediaUrl("page-123")).toBe("/api/media/pages/page-123");
    expect(buildCoverMediaUrl(null)).toBeNull();
    expect(buildCoverMediaUrl(undefined)).toBeNull();
    expect(formatPageCount(1)).toBe("1 page");
    expect(formatPageCount(18)).toBe("18 pages");
    expect(formatChapterCount(1)).toBe("1 chapter");
    expect(formatChapterCount(4)).toBe("4 chapters");
  });
});

describe("LibraryScreen", () => {
  it("renders the empty state with a CTA linking to /upload", async () => {
    listVolumesMock.mockResolvedValue([]);

    renderLibrary();

    expect(await screen.findByText("Your private library is empty")).toBeTruthy();

    const uploadLinks = screen.getAllByRole("link", { name: /upload/i });
    expect(uploadLinks.length).toBeGreaterThanOrEqual(2);
    for (const link of uploadLinks) {
      expect(link.getAttribute("href")).toBe("/upload");
    }
  });

  it("renders volumes, private cover thumbnails, placeholders, direction badges, and chapter statuses", async () => {
    const volumes = [
      makeVolume({
        id: "vol-rtl",
        title: "Crimson Blade Vol. 1",
        readingDirection: "rtl",
        coverPageId: "page-cover-99",
        chapters: [
          makeChapter({
            id: "ch-1",
            volumeId: "vol-rtl",
            chapterNumber: 1,
            title: "First Strike",
            status: "parsed",
            pageCount: 18,
          }),
          makeChapter({
            id: "ch-2",
            volumeId: "vol-rtl",
            chapterNumber: 2,
            title: "Night Ambush",
            status: "parsing",
            pageCount: 22,
          }),
          makeChapter({
            id: "ch-3",
            volumeId: "vol-rtl",
            chapterNumber: 3,
            title: "Broken Ink",
            status: "failed",
            pageCount: 14,
            errorMessage: "Vision provider timed out on page 7",
          }),
        ],
      }),
      makeVolume({
        id: "vol-ltr",
        title: "Western Comic Vol. 2",
        readingDirection: "ltr",
        coverPageId: null,
        chapters: [
          makeChapter({
            id: "ch-4",
            volumeId: "vol-ltr",
            chapterNumber: 1,
            title: "Prologue",
            status: "queued",
            pageCount: 1,
          }),
        ],
      }),
    ];

    listVolumesMock.mockResolvedValue(volumes);

    renderLibrary();

    expect(await screen.findByText("Crimson Blade Vol. 1")).toBeTruthy();
    expect(screen.getByText("Western Comic Vol. 2")).toBeTruthy();

    // Private cover thumbnail uses /api/media/pages/:coverPageId
    const coverImg = screen.getByAltText("Crimson Blade Vol. 1 cover") as HTMLImageElement;
    expect(coverImg.getAttribute("src")).toBe("/api/media/pages/page-cover-99");

    // Volume without coverPageId shows placeholder
    expect(screen.getByLabelText("Western Comic Vol. 2 cover placeholder")).toBeTruthy();

    // Reading direction badges & counts
    expect(screen.getByText("RTL")).toBeTruthy();
    expect(screen.getByText("LTR")).toBeTruthy();
    expect(screen.getByText("3 chapters")).toBeTruthy();
    expect(screen.getByText("1 chapter")).toBeTruthy();
    expect(screen.getByText("18 pages")).toBeTruthy();
    expect(screen.getByText("1 page")).toBeTruthy();

    // Live polling status indicator because parsing/queued chapters exist
    expect(screen.getByText("Live status updating")).toBeTruthy();

    // Status badges & error message
    expect(screen.getByText("Parsed")).toBeTruthy();
    expect(screen.getByText("Parsing")).toBeTruthy();
    expect(screen.getByText("Queued")).toBeTruthy();
    expect(screen.getByText("Failed")).toBeTruthy();
    expect(screen.getByText("Vision provider timed out on page 7")).toBeTruthy();

    // Voice casting links point to /volumes/:volumeId/voices
    const voiceLinks = screen.getAllByRole("link", { name: "Cast Voices & Audio" });
    expect(voiceLinks).toHaveLength(2);
    expect(voiceLinks[0]?.getAttribute("href")).toBe("/volumes/vol-rtl/voices");
    expect(voiceLinks[1]?.getAttribute("href")).toBe("/volumes/vol-ltr/voices");

    // Only parsed chapter renders a Read / Listen link to /reader/:chapterId
    const readerLinks = screen.getAllByRole("link", { name: "Read / Listen" });
    expect(readerLinks).toHaveLength(1);
    expect(readerLinks[0]?.getAttribute("href")).toBe("/reader/ch-1");
  });

  it("renders Read / Listen links only for parsed chapters and highlights audio-ready chapters", async () => {
    const volume = makeVolume({
      id: "vol-reader-links",
      title: "Reader Entry Vol. 1",
      chapters: [
        makeChapter({
          id: "ch-parsed-ready",
          volumeId: "vol-reader-links",
          chapterNumber: 1,
          title: "Voiced Chapter",
          status: "parsed",
          audioStatus: "ready",
        }),
        makeChapter({
          id: "ch-parsed-idle",
          volumeId: "vol-reader-links",
          chapterNumber: 2,
          title: "Silent Chapter",
          status: "parsed",
          audioStatus: "idle",
        }),
        makeChapter({
          id: "ch-uploading",
          volumeId: "vol-reader-links",
          chapterNumber: 3,
          title: "Uploading Chapter",
          status: "uploading",
          audioStatus: "idle",
        }),
        makeChapter({
          id: "ch-queued",
          volumeId: "vol-reader-links",
          chapterNumber: 4,
          title: "Queued Chapter",
          status: "queued",
          audioStatus: "idle",
        }),
        makeChapter({
          id: "ch-parsing",
          volumeId: "vol-reader-links",
          chapterNumber: 5,
          title: "Parsing Chapter",
          status: "parsing",
          audioStatus: "idle",
        }),
        makeChapter({
          id: "ch-failed",
          volumeId: "vol-reader-links",
          chapterNumber: 6,
          title: "Failed Chapter",
          status: "failed",
          audioStatus: "idle",
          errorMessage: "Parse failed",
        }),
      ],
    });

    listVolumesMock.mockResolvedValue([volume]);

    renderLibrary();

    expect(await screen.findByText("Reader Entry Vol. 1")).toBeTruthy();

    const readerLinks = screen.getAllByRole("link", { name: "Read / Listen" });
    expect(readerLinks).toHaveLength(2);
    expect(readerLinks[0]?.getAttribute("href")).toBe("/reader/ch-parsed-ready");
    expect(readerLinks[0]?.getAttribute("data-audio-ready")).toBe("true");
    expect(readerLinks[0]?.className).toContain("bg-accent");

    expect(readerLinks[1]?.getAttribute("href")).toBe("/reader/ch-parsed-idle");
    expect(readerLinks[1]?.getAttribute("data-audio-ready")).toBeNull();
    expect(readerLinks[1]?.className).toContain("bg-surface-elevated");
  });

  it("retries a failed chapter when clicking Retry parse", async () => {
    const failedVolume = makeVolume({
      id: "vol-retry",
      title: "Retry Saga",
      chapters: [
        makeChapter({
          id: "ch-failed-42",
          volumeId: "vol-retry",
          chapterNumber: 4,
          title: "Lost Page",
          status: "failed",
          errorMessage: "Model returned invalid JSON",
        }),
      ],
    });

    listVolumesMock.mockResolvedValue([failedVolume]);
    retryChapterParseMock.mockResolvedValue({ chapterId: "ch-failed-42", status: "queued" });

    renderLibrary();

    const retryButton = await screen.findByRole("button", { name: "Retry parse" });
    fireEvent.click(retryButton);
    flush();

    await waitFor(() => {
      expect(retryChapterParseMock).toHaveBeenCalledWith({ chapterId: "ch-failed-42" });
    });
  });

  it("guards volume deletion behind a confirmation Dialog", async () => {
    const volume = makeVolume({
      id: "vol-del-1",
      title: "Delete Me Vol. 1",
      chapters: [makeChapter({ id: "ch-del-1", volumeId: "vol-del-1", status: "parsed" })],
    });

    listVolumesMock.mockResolvedValue([volume]);
    deleteVolumeMock.mockResolvedValue({
      deleted: true,
      volumeId: "vol-del-1",
      deletedObjectCount: 24,
    });

    renderLibrary();

    const triggerButton = await screen.findByRole("button", {
      name: "Delete volume Delete Me Vol. 1",
    });

    // Dialog should not be open yet
    expect(screen.queryByRole("dialog")).toBeNull();

    // Open dialog, then cancel -> mutation must not be called
    fireEvent.click(triggerButton);
    flush();

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText('Delete "Delete Me Vol. 1"?')).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    flush();

    await waitFor(() => {
      const closedDialog = screen.queryByRole("dialog");
      expect(closedDialog === null || closedDialog.hasAttribute("hidden")).toBe(true);
    });
    expect(deleteVolumeMock).not.toHaveBeenCalled();

    // Open again and confirm
    fireEvent.click(triggerButton);
    flush();

    const confirmDialog = screen.getByRole("dialog");
    fireEvent.click(within(confirmDialog).getByRole("button", { name: "Delete volume" }));
    flush();

    await waitFor(() => {
      expect(deleteVolumeMock).toHaveBeenCalledWith({ volumeId: "vol-del-1" });
    });
  });

  it("guards chapter deletion behind a confirmation Dialog", async () => {
    const volume = makeVolume({
      id: "vol-2",
      title: "Chapter Delete Vol.",
      chapters: [
        makeChapter({
          id: "ch-remove-7",
          volumeId: "vol-2",
          chapterNumber: 7,
          title: "The Final Panel",
          status: "parsed",
        }),
      ],
    });

    listVolumesMock.mockResolvedValue([volume]);
    deleteChapterMock.mockResolvedValue({
      deleted: true,
      chapterId: "ch-remove-7",
      deletedObjectCount: 24,
    });

    renderLibrary();

    const deleteChapterButton = await screen.findByRole("button", {
      name: "Delete chapter 7: The Final Panel",
    });

    fireEvent.click(deleteChapterButton);
    flush();

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Delete Chapter 7?")).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: "Delete chapter" }));
    flush();

    await waitFor(() => {
      expect(deleteChapterMock).toHaveBeenCalledWith({ chapterId: "ch-remove-7" });
    });
  });
});
