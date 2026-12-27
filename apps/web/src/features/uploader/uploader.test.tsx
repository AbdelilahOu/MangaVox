import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { SplitOptions, SplitPage } from "~/lib/pdf-splitter";

import {
  createDefaultUploadApiClient,
  runChapterUpload,
  type UploadApiClient,
  UploaderScreen,
} from "./index";

afterEach(() => {
  cleanup();
});

function makeFakeWebpBlob(sizeBytes = 128): Blob {
  const bytes = new Uint8Array(sizeBytes);
  bytes.set([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50], 0);
  return new Blob([bytes], { type: "image/webp" });
}

function makeFakeSplitPages(count: number): SplitPage[] {
  return Array.from({ length: count }, (_, idx) => ({
    pageNumber: idx + 1,
    blob: makeFakeWebpBlob(200 + idx),
    width: 1200,
    height: 1800,
    byteSize: 200 + idx,
    sourceName: `page-${idx + 1}.webp`,
  }));
}

function createMockApiClient(overrides: Partial<UploadApiClient> = {}): UploadApiClient {
  return {
    createVolume: vi.fn(async (input) => ({
      id: "vol-test-1",
      title: input.title,
      readingDirection: input.readingDirection,
    })),
    createChapter: vi.fn(async (input) => ({
      id: "ch-test-1",
      volumeId: input.volumeId,
      title: input.title,
      chapterNumber: input.chapterNumber,
    })),
    registerPages: vi.fn(async (input) => ({
      chapterId: input.chapterId,
      pageCount: input.pageCount,
      pages: Array.from({ length: input.pageCount }, (_, idx) => ({
        id: `page-test-${idx + 1}`,
        pageNumber: idx + 1,
        uploadUrl: `/api/media/pages/page-test-${idx + 1}`,
      })),
    })),
    uploadPage: vi.fn(async () => {}),
    completeUpload: vi.fn(async (input) => ({
      id: input.chapterId,
      status: "queued",
    })),
    startChapterParse: vi.fn(async (input) => ({
      chapterId: input.chapterId,
      status: "queued",
      workflowInstanceId: "wf-test-1",
    })),
    ...overrides,
  };
}

async function waitForMicrotasks(ticks = 6): Promise<void> {
  for (let i = 0; i < ticks; i += 1) {
    await Promise.resolve();
  }
  flush();
}

describe("upload-orchestrator", () => {
  it("runs the full pipeline with bounded concurrency and emits progress transitions", async () => {
    const stages: string[] = [];
    let inFlight = 0;
    let maxInFlight = 0;

    const apiClient = createMockApiClient({
      uploadPage: vi.fn(async () => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 10));
        inFlight -= 1;
      }),
    });

    const splitFiles = vi.fn(async (_files: readonly File[], options?: SplitOptions) => {
      const pages = makeFakeSplitPages(5);
      for (const page of pages) {
        options?.onPageProgress?.({
          completedPages: page.pageNumber,
          totalPages: pages.length,
          currentPageNumber: page.pageNumber,
        });
      }
      return pages;
    });

    const result = await runChapterUpload({
      files: [new File(["pdf"], "demo.pdf", { type: "application/pdf" })],
      form: {
        volumeTitle: "Test Volume",
        chapterTitle: "Chapter 1",
        chapterNumber: 1,
        readingDirection: "rtl",
      },
      apiClient,
      splitFiles,
      uploadConcurrency: 2,
      onProgress: (state) => {
        if (stages[stages.length - 1] !== state.stage) {
          stages.push(state.stage);
        }
      },
    });

    expect(result).toEqual({
      volumeId: "vol-test-1",
      chapterId: "ch-test-1",
      pageCount: 5,
      workflowInstanceId: "wf-test-1",
    });
    expect(maxInFlight).toBeLessThanOrEqual(2);
    expect(apiClient.createVolume).toHaveBeenCalledWith({
      title: "Test Volume",
      readingDirection: "rtl",
    });
    expect(apiClient.createChapter).toHaveBeenCalledWith({
      volumeId: "vol-test-1",
      title: "Chapter 1",
      chapterNumber: 1,
    });
    expect(apiClient.registerPages).toHaveBeenCalledWith({
      chapterId: "ch-test-1",
      pageCount: 5,
    });
    expect(apiClient.uploadPage).toHaveBeenCalledTimes(5);
    expect(apiClient.completeUpload).toHaveBeenCalledWith({ chapterId: "ch-test-1" });
    expect(apiClient.startChapterParse).toHaveBeenCalledWith({ chapterId: "ch-test-1" });
    expect(stages).toEqual([
      "creating",
      "splitting",
      "registering",
      "uploading",
      "completing",
      "queuing",
      "queued",
    ]);
  });

  it("sends PUT /api/media/pages/:pageId with image/webp and dimension headers", async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    const apiClient = createDefaultUploadApiClient(fetchMock as unknown as typeof fetch);
    const blob = makeFakeWebpBlob(256);

    await apiClient.uploadPage({
      pageId: "page-42",
      uploadUrl: "/api/media/pages/page-42",
      blob,
      width: 1400,
      height: 2000,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/media/pages/page-42", {
      method: "PUT",
      credentials: "include",
      headers: {
        "Content-Type": "image/webp",
        "X-Page-Width": "1400",
        "X-Page-Height": "2000",
      },
      body: blob,
      signal: undefined,
    });
  });
});

describe("UploaderScreen", () => {
  it("defaults reading direction to RTL, allows switching to LTR, and validates required fields", () => {
    const apiClient = createMockApiClient();
    render(() => <UploaderScreen apiClient={apiClient} />);

    const rtlRadio = screen.getByRole("radio", { name: /RTL/i });
    const ltrRadio = screen.getByRole("radio", { name: /LTR/i });
    expect(rtlRadio.getAttribute("aria-checked")).toBe("true");
    expect(ltrRadio.getAttribute("aria-checked")).toBe("false");

    fireEvent.click(ltrRadio);
    flush();

    expect(rtlRadio.getAttribute("aria-checked")).toBe("false");
    expect(ltrRadio.getAttribute("aria-checked")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Split & Upload Chapter" }));
    flush();

    expect(screen.getByText(/Select a PDF file/i)).toBeTruthy();
    expect(screen.getByText("Enter a volume title.")).toBeTruthy();
    expect(apiClient.createVolume).not.toHaveBeenCalled();
  });

  it("uploads a dropped PDF, updates progress, and links to /dashboard when queued", async () => {
    const apiClient = createMockApiClient();
    const splitFiles = vi.fn(async (_files: readonly File[], options?: SplitOptions) => {
      const pages = makeFakeSplitPages(2);
      options?.onPageProgress?.({ completedPages: 1, totalPages: 2, currentPageNumber: 1 });
      options?.onPageProgress?.({ completedPages: 2, totalPages: 2, currentPageNumber: 2 });
      return pages;
    });

    render(() => <UploaderScreen apiClient={apiClient} splitFiles={splitFiles} />);

    const fileInput = screen.getByLabelText("Select manga PDF or page images") as HTMLInputElement;
    const pdfFile = new File(["pdf-content"], "Dragon-Ball-Vol-1.pdf", {
      type: "application/pdf",
    });

    Object.defineProperty(fileInput, "files", {
      value: [pdfFile],
      configurable: true,
    });
    fireEvent.change(fileInput);
    flush();

    // Auto-derived volume title from filename
    const volumeInput = screen.getByLabelText("Volume Title") as HTMLInputElement;
    expect(volumeInput.value).toBe("Dragon Ball Vol 1");

    fireEvent.click(screen.getByRole("button", { name: "Split & Upload Chapter" }));
    await waitForMicrotasks(12);

    expect(screen.getByText(/Queued for parsing/i)).toBeTruthy();
    expect(screen.getByText(/Uploaded 2 WebP pages/i)).toBeTruthy();

    const dashboardLink = screen.getByRole("link", { name: "Go to Library" });
    expect(dashboardLink.getAttribute("href")).toBe("/dashboard");
    expect(apiClient.createVolume).toHaveBeenCalledWith({
      title: "Dragon Ball Vol 1",
      readingDirection: "rtl",
    });
    expect(apiClient.startChapterParse).toHaveBeenCalledWith({ chapterId: "ch-test-1" });
  });

  it("shows an error alert on failure and succeeds when the user clicks Retry Upload", async () => {
    let attempts = 0;
    const apiClient = createMockApiClient({
      uploadPage: vi.fn(async () => {
        attempts += 1;
        if (attempts === 1) {
          throw new Error("Network timeout while uploading page 1.");
        }
      }),
    });

    const splitFiles = vi.fn(async () => makeFakeSplitPages(1));

    render(() => <UploaderScreen apiClient={apiClient} splitFiles={splitFiles} />);

    const fileInput = screen.getByLabelText("Select manga PDF or page images") as HTMLInputElement;
    const imgFile = new File(["img"], "page-1.png", { type: "image/png" });
    Object.defineProperty(fileInput, "files", {
      value: [imgFile],
      configurable: true,
    });
    fireEvent.change(fileInput);
    flush();

    fireEvent.click(screen.getByRole("button", { name: "Split & Upload Chapter" }));
    await waitForMicrotasks(12);

    expect(screen.getByRole("alert").textContent).toContain(
      "Network timeout while uploading page 1.",
    );

    const retryButton = screen.getByRole("button", { name: "Retry Upload" });
    fireEvent.click(retryButton);
    await waitForMicrotasks(12);

    expect(screen.getByText(/Queued for parsing/i)).toBeTruthy();
    expect(apiClient.startChapterParse).toHaveBeenCalledTimes(1);
  });
});
