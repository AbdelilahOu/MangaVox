import { describe, expect, it, vi } from "vite-plus/test";

import {
  adaptPdfDocumentProxy,
  classifyUploadFiles,
  computeScaledDimensions,
  type CanvasLike,
  type PdfDocumentLike,
  type PdfDocumentProxyLike,
  type PdfPageLike,
  sortFilesNaturally,
  splitImagesToWebpPages,
  splitPdfToWebpPages,
  splitUploadFilesToWebpPages,
} from "./pdf-splitter";

function makeFakeFile(name: string, type: string, content = "fake-bytes"): File {
  return new File([content], name, { type });
}

function makeFakeWebpBlob(sizeBytes = 64): Blob {
  const bytes = new Uint8Array(sizeBytes);
  // RIFF....WEBP magic bytes
  bytes.set([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50], 0);
  return new Blob([bytes], { type: "image/webp" });
}

describe("pdf-splitter / file classification & natural sorting", () => {
  it("sorts filenames naturally so page-2 precedes page-10", () => {
    const files = [
      makeFakeFile("page-10.png", "image/png"),
      makeFakeFile("page-2.png", "image/png"),
      makeFakeFile("page-1.png", "image/png"),
      makeFakeFile("page-12.png", "image/png"),
    ];

    const sorted = sortFilesNaturally(files);
    expect(sorted.map((file) => file.name)).toEqual([
      "page-1.png",
      "page-2.png",
      "page-10.png",
      "page-12.png",
    ]);
  });

  it("classifies a single PDF file", () => {
    const pdf = makeFakeFile("chapter-01.pdf", "application/pdf");
    const result = classifyUploadFiles([pdf]);

    expect(result).toEqual({
      ok: true,
      kind: "pdf",
      file: pdf,
    });
  });

  it("classifies multiple images and returns them in natural order", () => {
    const files = [
      makeFakeFile("010.webp", "image/webp"),
      makeFakeFile("002.jpg", "image/jpeg"),
      makeFakeFile("001.png", "image/png"),
    ];

    const result = classifyUploadFiles(files);
    expect(result.ok).toBe(true);
    if (result.ok && result.kind === "images") {
      expect(result.files.map((file) => file.name)).toEqual(["001.png", "002.jpg", "010.webp"]);
    }
  });

  it("rejects empty selections, mixed PDF + images, multiple PDFs, and unsupported files", () => {
    expect(classifyUploadFiles([]).ok).toBe(false);

    const mixed = classifyUploadFiles([
      makeFakeFile("ch1.pdf", "application/pdf"),
      makeFakeFile("p1.png", "image/png"),
    ]);
    expect(mixed.ok).toBe(false);

    const multiPdf = classifyUploadFiles([
      makeFakeFile("ch1.pdf", "application/pdf"),
      makeFakeFile("ch2.pdf", "application/pdf"),
    ]);
    expect(multiPdf.ok).toBe(false);

    const unsupported = classifyUploadFiles([makeFakeFile("notes.txt", "text/plain")]);
    expect(unsupported.ok).toBe(false);
  });

  it("scales oversized dimensions down proportionally while keeping smaller ones intact", () => {
    expect(computeScaledDimensions(4000, 2000, 2000)).toEqual({
      width: 2000,
      height: 1000,
      scale: 0.5,
    });

    expect(computeScaledDimensions(1200, 1800, 2200)).toEqual({
      width: 1200,
      height: 1800,
      scale: 1,
    });
  });
});

describe("pdf-splitter / server-side guard", () => {
  it("refuses to run PDF or image splitting outside the browser", async () => {
    const pdf = makeFakeFile("vol1.pdf", "application/pdf");
    const img = makeFakeFile("p1.png", "image/png");

    await expect(splitPdfToWebpPages(pdf, { deps: { isBrowser: () => false } })).rejects.toThrow(
      "only run in the browser",
    );

    await expect(
      splitImagesToWebpPages([img], { deps: { isBrowser: () => false } }),
    ).rejects.toThrow("only run in the browser");

    await expect(
      splitUploadFilesToWebpPages([pdf], { deps: { isBrowser: () => false } }),
    ).rejects.toThrow("only run in the browser");
  });
});

describe("pdf-splitter / sequential PDF & image rendering", () => {
  it("renders PDF pages sequentially, releases canvases, calls page.cleanup() and pdf.destroy()", async () => {
    const events: string[] = [];
    const createdCanvases: CanvasLike[] = [];
    const progressEvents: Array<{
      completedPages: number;
      totalPages: number;
      currentPageNumber: number;
    }> = [];

    const makeMockPage = (pageNumber: number): PdfPageLike => ({
      getViewport: ({ scale }) => ({
        width: 800 * scale,
        height: 1200 * scale,
      }),
      render: () => {
        events.push(`render:${pageNumber}`);
        return {
          promise: Promise.resolve(),
        };
      },
      cleanup: () => {
        events.push(`cleanup:${pageNumber}`);
      },
    });

    const mockPdf: PdfDocumentLike = {
      numPages: 3,
      getPage: async (pageNumber) => {
        events.push(`getPage:${pageNumber}`);
        return makeMockPage(pageNumber);
      },
      destroy: vi.fn(async () => {
        events.push("destroy");
      }),
    };

    const result = await splitPdfToWebpPages(makeFakeFile("manga.pdf", "application/pdf"), {
      maxDimension: 1800,
      pdfScale: 2,
      quality: 0.8,
      onPageProgress: (progress) => progressEvents.push(progress),
      deps: {
        isBrowser: () => true,
        loadPdfDocument: async () => mockPdf,
        createCanvas: (width, height) => {
          const canvas: CanvasLike = {
            width,
            height,
            getContext: () => ({}) as CanvasRenderingContext2D,
          };
          createdCanvases.push(canvas);
          return canvas;
        },
        releaseCanvas: (canvas) => {
          canvas.width = 0;
          canvas.height = 0;
          events.push("releaseCanvas");
        },
        canvasToWebpBlob: async (_canvas, quality) => {
          expect(quality).toBe(0.8);
          return makeFakeWebpBlob(128);
        },
      },
    });

    expect(result).toHaveLength(3);
    expect(result.map((page) => page.pageNumber)).toEqual([1, 2, 3]);
    // Base 800x1200 with maxDimension 1800 -> scale = min(2, 1800/1200) = 1.5 -> 1200x1800
    expect(result[0]).toMatchObject({
      pageNumber: 1,
      width: 1200,
      height: 1800,
      byteSize: 128,
    });
    expect(progressEvents).toEqual([
      { completedPages: 1, totalPages: 3, currentPageNumber: 1 },
      { completedPages: 2, totalPages: 3, currentPageNumber: 2 },
      { completedPages: 3, totalPages: 3, currentPageNumber: 3 },
    ]);

    // Verify strict sequential lifecycle per page and final destroy()
    expect(events).toEqual([
      "getPage:1",
      "render:1",
      "releaseCanvas",
      "cleanup:1",
      "getPage:2",
      "render:2",
      "releaseCanvas",
      "cleanup:2",
      "getPage:3",
      "render:3",
      "releaseCanvas",
      "cleanup:3",
      "destroy",
    ]);

    // All canvases must have been zeroed out to release backing memory
    expect(createdCanvases.every((c) => c.width === 0 && c.height === 0)).toBe(true);
    expect(mockPdf.destroy).toHaveBeenCalledTimes(1);
  });

  it("normalizes naturally sorted images to WebP blobs via canvas and closes decoded bitmaps", async () => {
    const drawImage = vi.fn();
    const closeSpy = vi.fn();
    const progressEvents: number[] = [];

    const files = [
      makeFakeFile("page-10.jpg", "image/jpeg"),
      makeFakeFile("page-2.png", "image/png"),
    ];

    const result = await splitUploadFilesToWebpPages(files, {
      maxDimension: 1000,
      onPageProgress: (progress) => progressEvents.push(progress.completedPages),
      deps: {
        isBrowser: () => true,
        decodeImage: async (file) => ({
          width: file.name === "page-2.png" ? 2000 : 800,
          height: file.name === "page-2.png" ? 1000 : 1000,
          source: {} as CanvasImageSource,
          close: closeSpy,
        }),
        createCanvas: (width, height) => ({
          width,
          height,
          getContext: () => ({ drawImage }) as unknown as CanvasRenderingContext2D,
        }),
        releaseCanvas: (canvas) => {
          canvas.width = 0;
          canvas.height = 0;
        },
        canvasToWebpBlob: async () => makeFakeWebpBlob(256),
      },
    });

    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      pageNumber: 1,
      sourceName: "page-2.png",
      width: 1000,
      height: 500,
      byteSize: 256,
    });
    expect(result[1]).toMatchObject({
      pageNumber: 2,
      sourceName: "page-10.jpg",
      width: 800,
      height: 1000,
      byteSize: 256,
    });
    expect(drawImage).toHaveBeenCalledTimes(2);
    expect(closeSpy).toHaveBeenCalledTimes(2);
    expect(progressEvents).toEqual([1, 2]);
  });
});

describe("pdf-splitter / pdfjs-dist v6 document proxy adapter", () => {
  it("adapts a pdfjs-dist v6 PDFDocumentProxy without .destroy() using cleanup() and loadingTask.destroy()", async () => {
    const events: string[] = [];

    const loadingTask = {
      destroy: vi.fn(async () => {
        events.push("loadingTask.destroy");
      }),
    };

    // Mirrors pdfjs-dist v6 PDFDocumentProxy: no .destroy property, only .cleanup() + .loadingTask
    const v6DocumentProxy: PdfDocumentProxyLike = {
      numPages: 1,
      getPage: async () => ({
        getViewport: ({ scale }) => ({ width: 600 * scale, height: 900 * scale }),
        render: () => {
          events.push("render:1");
          return { promise: Promise.resolve() };
        },
        cleanup: () => {
          events.push("page.cleanup:1");
        },
      }),
      cleanup: vi.fn(async () => {
        events.push("document.cleanup");
      }),
      loadingTask,
    };

    expect("destroy" in v6DocumentProxy).toBe(false);

    const adapted = adaptPdfDocumentProxy(v6DocumentProxy, loadingTask);
    const pages = await splitPdfToWebpPages(makeFakeFile("v6.pdf", "application/pdf"), {
      deps: {
        isBrowser: () => true,
        loadPdfDocument: async () => adapted,
        createCanvas: (width, height) => ({
          width,
          height,
          getContext: () => ({}) as CanvasRenderingContext2D,
        }),
        releaseCanvas: (canvas) => {
          canvas.width = 0;
          canvas.height = 0;
        },
        canvasToWebpBlob: async () => makeFakeWebpBlob(96),
      },
    });

    expect(pages).toHaveLength(1);
    expect(v6DocumentProxy.cleanup).toHaveBeenCalledTimes(1);
    expect(loadingTask.destroy).toHaveBeenCalledTimes(1);
    expect(events).toEqual([
      "render:1",
      "page.cleanup:1",
      "document.cleanup",
      "loadingTask.destroy",
    ]);
  });

  it("falls back to documentProxy.loadingTask.destroy() and still destroys task if cleanup() rejects", async () => {
    const destroyTask = vi.fn(async () => {});
    const v6DocumentProxy: PdfDocumentProxyLike = {
      numPages: 0,
      getPage: async () => {
        throw new Error("unused");
      },
      cleanup: vi.fn(async () => {
        throw new Error("cleanup failed");
      }),
      loadingTask: {
        destroy: destroyTask,
      },
    };

    const adapted = adaptPdfDocumentProxy(v6DocumentProxy);

    await expect(adapted.destroy()).rejects.toThrow("cleanup failed");
    expect(destroyTask).toHaveBeenCalledTimes(1);
  });

  it("defensively handles documents without destroy() and pages without cleanup()", async () => {
    const barePdf = {
      numPages: 1,
      getPage: async () =>
        ({
          getViewport: ({ scale }: { scale: number }) => ({
            width: 500 * scale,
            height: 700 * scale,
          }),
          render: () => ({ promise: Promise.resolve() }),
        }) as unknown as PdfPageLike,
    } as unknown as PdfDocumentLike;

    const pages = await splitPdfToWebpPages(makeFakeFile("bare.pdf", "application/pdf"), {
      deps: {
        isBrowser: () => true,
        loadPdfDocument: async () => barePdf,
        createCanvas: (width, height) => ({
          width,
          height,
          getContext: () => ({}) as CanvasRenderingContext2D,
        }),
        releaseCanvas: (canvas) => {
          canvas.width = 0;
          canvas.height = 0;
        },
        canvasToWebpBlob: async () => makeFakeWebpBlob(64),
      },
    });

    expect(pages).toHaveLength(1);
  });
});
