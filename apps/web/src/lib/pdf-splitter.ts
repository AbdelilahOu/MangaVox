export const PDF_MIME_TYPE = "application/pdf";

export const SUPPORTED_IMAGE_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

export const ACCEPTED_UPLOAD_ACCEPT = ".pdf,application/pdf,image/png,image/jpeg,image/webp";

export const DEFAULT_WEBP_QUALITY = 0.85;
export const DEFAULT_MAX_DIMENSION = 2200;
export const DEFAULT_PDF_BASE_SCALE = 2;
export const MAX_PAGES_PER_CHAPTER = 500;

const SUPPORTED_IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp"] as const;

const naturalCollator = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});

export interface SplitPage {
  pageNumber: number;
  blob: Blob;
  width: number;
  height: number;
  byteSize: number;
  sourceName?: string;
}

export interface SplitProgress {
  completedPages: number;
  totalPages: number;
  currentPageNumber: number;
}

export interface PdfViewportLike {
  width: number;
  height: number;
}

export interface PdfPageLike {
  getViewport(params: { scale: number }): PdfViewportLike;
  render(params: {
    canvas: HTMLCanvasElement | null;
    canvasContext?: CanvasRenderingContext2D;
    viewport: PdfViewportLike;
  }): { promise: Promise<void> };
  cleanup(): void;
}

export interface PdfDocumentLike {
  numPages: number;
  getPage(pageNumber: number): Promise<PdfPageLike>;
  destroy(): Promise<void> | void;
}

export interface PdfDocumentLoadingTaskLike {
  destroy?: () => Promise<void> | void;
}

export interface PdfDocumentProxyLike {
  numPages: number;
  getPage(pageNumber: number): Promise<PdfPageLike>;
  cleanup?: (keepLoadedFonts?: boolean) => Promise<unknown> | void;
  destroy?: () => Promise<void> | void;
  loadingTask?: PdfDocumentLoadingTaskLike | null;
}

export interface CanvasLike {
  width: number;
  height: number;
  getContext(contextId: "2d"): CanvasRenderingContext2D | null;
}

export interface DecodedImageLike {
  width: number;
  height: number;
  source: CanvasImageSource;
  close?: () => void;
}

export interface PdfSplitterDeps {
  isBrowser: () => boolean;
  loadPdfDocument: (data: Uint8Array) => Promise<PdfDocumentLike>;
  createCanvas: (width: number, height: number) => CanvasLike;
  releaseCanvas: (canvas: CanvasLike) => void;
  canvasToWebpBlob: (canvas: CanvasLike, quality: number) => Promise<Blob>;
  decodeImage: (file: File) => Promise<DecodedImageLike>;
}

export interface SplitOptions {
  quality?: number;
  maxDimension?: number;
  pdfScale?: number;
  maxPages?: number;
  onPageProgress?: (progress: SplitProgress) => void;
  signal?: AbortSignal;
  deps?: Partial<PdfSplitterDeps>;
}

export type UploadFileClassification =
  | { ok: true; kind: "pdf"; file: File }
  | { ok: true; kind: "images"; files: File[] }
  | { ok: false; error: string };

export function compareNaturalNames(a: string, b: string): number {
  const diff = naturalCollator.compare(a, b);
  if (diff !== 0) {
    return diff;
  }
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

export function sortFilesNaturally<T extends { name: string }>(files: readonly T[]): T[] {
  return [...files].sort((a, b) => compareNaturalNames(a.name, b.name));
}

export function isPdfFile(file: Pick<File, "name" | "type">): boolean {
  const mime = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
  if (mime === PDF_MIME_TYPE) {
    return true;
  }
  return file.name.trim().toLowerCase().endsWith(".pdf");
}

export function isSupportedImageFile(file: Pick<File, "name" | "type">): boolean {
  const mime = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
  if ((SUPPORTED_IMAGE_MIME_TYPES as readonly string[]).includes(mime)) {
    return true;
  }
  const lowerName = file.name.trim().toLowerCase();
  return SUPPORTED_IMAGE_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
}

export function classifyUploadFiles(
  files: readonly File[],
  options: { maxPages?: number } = {},
): UploadFileClassification {
  if (files.length === 0) {
    return {
      ok: false,
      error: "Select a PDF file or one or more PNG, JPEG, or WebP page images.",
    };
  }

  const maxPages = options.maxPages ?? MAX_PAGES_PER_CHAPTER;
  const pdfFiles: File[] = [];
  const imageFiles: File[] = [];
  const unsupportedFiles: File[] = [];

  for (const file of files) {
    if (isPdfFile(file)) {
      pdfFiles.push(file);
    } else if (isSupportedImageFile(file)) {
      imageFiles.push(file);
    } else {
      unsupportedFiles.push(file);
    }
  }

  if (unsupportedFiles.length > 0) {
    const names = unsupportedFiles
      .slice(0, 3)
      .map((file) => file.name)
      .join(", ");
    const extra = unsupportedFiles.length > 3 ? ` (+${unsupportedFiles.length - 3} more)` : "";
    return {
      ok: false,
      error: `Unsupported file type: ${names}${extra}. Drop a .pdf or PNG, JPEG, or WebP images.`,
    };
  }

  if (pdfFiles.length > 0 && imageFiles.length > 0) {
    return {
      ok: false,
      error: "Choose either a single PDF file or page images, not both at once.",
    };
  }

  if (pdfFiles.length > 1) {
    return {
      ok: false,
      error: "Upload one PDF file at a time, or select multiple page images.",
    };
  }

  if (pdfFiles.length === 1) {
    const pdfFile = pdfFiles[0];
    if (!pdfFile) {
      return {
        ok: false,
        error: "Select a valid PDF file.",
      };
    }
    return {
      ok: true,
      kind: "pdf",
      file: pdfFile,
    };
  }

  if (imageFiles.length > maxPages) {
    return {
      ok: false,
      error: `Chapters support at most ${maxPages} pages (selected ${imageFiles.length}).`,
    };
  }

  return {
    ok: true,
    kind: "images",
    files: sortFilesNaturally(imageFiles),
  };
}

export function computeScaledDimensions(
  width: number,
  height: number,
  maxDimension: number,
): { width: number; height: number; scale: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new RangeError("Image dimensions must be positive finite numbers.");
  }
  if (!Number.isFinite(maxDimension) || maxDimension < 1) {
    throw new RangeError("maxDimension must be a positive finite number.");
  }

  const longestSide = Math.max(width, height);
  const scale = longestSide > maxDimension ? maxDimension / longestSide : 1;

  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    scale,
  };
}

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException("Splitting was cancelled.", "AbortError");
  }
}

function defaultIsBrowser(): boolean {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

function assertBrowserRuntime(deps: PdfSplitterDeps): void {
  if (!deps.isBrowser()) {
    throw new Error("PDF and image splitting can only run in the browser.");
  }
}

export function adaptPdfDocumentProxy(
  documentProxy: PdfDocumentProxyLike,
  loadingTask?: PdfDocumentLoadingTaskLike | null,
): PdfDocumentLike {
  return {
    get numPages() {
      return documentProxy.numPages;
    },
    getPage: (pageNumber: number) => documentProxy.getPage(pageNumber),
    destroy: async () => {
      let cleanupError: unknown;
      if (typeof documentProxy.cleanup === "function") {
        try {
          await documentProxy.cleanup();
        } catch (error) {
          cleanupError = error;
        }
      }

      if (loadingTask && typeof loadingTask.destroy === "function") {
        await loadingTask.destroy();
      } else if (
        documentProxy.loadingTask &&
        typeof documentProxy.loadingTask.destroy === "function"
      ) {
        await documentProxy.loadingTask.destroy();
      } else if (typeof documentProxy.destroy === "function") {
        await documentProxy.destroy();
      }

      if (cleanupError !== undefined) {
        throw cleanupError;
      }
    },
  };
}

async function defaultLoadPdfDocument(data: Uint8Array): Promise<PdfDocumentLike> {
  if (!defaultIsBrowser()) {
    throw new Error("PDF and image splitting can only run in the browser.");
  }

  const [pdfjs, workerUrlModule] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);

  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrlModule.default;
  }

  const loadingTask = pdfjs.getDocument({
    data,
    useSystemFonts: true,
  });

  try {
    const documentProxy = await loadingTask.promise;
    return adaptPdfDocumentProxy(documentProxy as unknown as PdfDocumentProxyLike, loadingTask);
  } catch (error) {
    if (typeof loadingTask.destroy === "function") {
      await loadingTask.destroy().catch(() => {});
    }
    throw error;
  }
}

function defaultCreateCanvas(width: number, height: number): CanvasLike {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function defaultReleaseCanvas(canvas: CanvasLike): void {
  canvas.width = 0;
  canvas.height = 0;
}

async function defaultCanvasToWebpBlob(canvas: CanvasLike, quality: number): Promise<Blob> {
  const htmlCanvas = canvas as HTMLCanvasElement;
  if (typeof htmlCanvas.toBlob !== "function") {
    throw new Error("Canvas WebP export is not supported in this browser.");
  }

  const blob = await new Promise<Blob | null>((resolve) => {
    htmlCanvas.toBlob((result) => resolve(result), "image/webp", quality);
  });

  if (!blob || blob.size === 0) {
    throw new Error("Failed to encode page canvas to WebP.");
  }

  if (blob.type && blob.type !== "image/webp") {
    throw new Error(
      `Browser does not support WebP canvas encoding (received ${blob.type}). Try a modern Chromium, Firefox, or Safari browser.`,
    );
  }

  return blob;
}

async function defaultDecodeImage(file: File): Promise<DecodedImageLike> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file);
    return {
      width: bitmap.width,
      height: bitmap.height,
      source: bitmap,
      close: () => bitmap.close(),
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error(`Failed to decode image "${file.name}".`));
      element.src = objectUrl;
    });

    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      source: img,
      close: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

function resolveDeps(overrides?: Partial<PdfSplitterDeps>): PdfSplitterDeps {
  return {
    isBrowser: overrides?.isBrowser ?? defaultIsBrowser,
    loadPdfDocument: overrides?.loadPdfDocument ?? defaultLoadPdfDocument,
    createCanvas: overrides?.createCanvas ?? defaultCreateCanvas,
    releaseCanvas: overrides?.releaseCanvas ?? defaultReleaseCanvas,
    canvasToWebpBlob: overrides?.canvasToWebpBlob ?? defaultCanvasToWebpBlob,
    decodeImage: overrides?.decodeImage ?? defaultDecodeImage,
  };
}

function resolveOptions(options: SplitOptions = {}) {
  const quality = options.quality ?? DEFAULT_WEBP_QUALITY;
  const maxDimension = options.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const pdfScale = options.pdfScale ?? DEFAULT_PDF_BASE_SCALE;
  const maxPages = options.maxPages ?? MAX_PAGES_PER_CHAPTER;

  if (!Number.isFinite(quality) || quality <= 0 || quality > 1) {
    throw new RangeError("quality must be a number in (0, 1].");
  }
  if (!Number.isFinite(maxDimension) || maxDimension < 1) {
    throw new RangeError("maxDimension must be a positive number.");
  }
  if (!Number.isFinite(pdfScale) || pdfScale <= 0) {
    throw new RangeError("pdfScale must be a positive number.");
  }

  return {
    quality,
    maxDimension,
    pdfScale,
    maxPages,
    onPageProgress: options.onPageProgress,
    signal: options.signal,
    deps: resolveDeps(options.deps),
  };
}

export async function splitPdfToWebpPages(
  file: File,
  options: SplitOptions = {},
): Promise<SplitPage[]> {
  const resolved = resolveOptions(options);
  assertBrowserRuntime(resolved.deps);
  assertNotAborted(resolved.signal);

  const bytes = new Uint8Array(await file.arrayBuffer());
  assertNotAborted(resolved.signal);

  const pdf = await resolved.deps.loadPdfDocument(bytes);

  try {
    const totalPages = pdf.numPages;
    if (totalPages < 1) {
      throw new Error("The selected PDF contains no pages.");
    }
    if (totalPages > resolved.maxPages) {
      throw new Error(
        `Chapters support at most ${resolved.maxPages} pages (this PDF has ${totalPages}).`,
      );
    }

    const pages: SplitPage[] = [];

    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber += 1) {
      assertNotAborted(resolved.signal);
      const page = await pdf.getPage(pageNumber);

      try {
        const baseViewport = page.getViewport({ scale: 1 });
        const longestSide = Math.max(baseViewport.width, baseViewport.height, 1);
        const scale = Math.min(resolved.pdfScale, resolved.maxDimension / longestSide);
        const viewport = page.getViewport({ scale });
        const width = Math.max(1, Math.round(viewport.width));
        const height = Math.max(1, Math.round(viewport.height));

        const canvas = resolved.deps.createCanvas(width, height);
        try {
          const context = canvas.getContext("2d");
          if (!context) {
            throw new Error(`Unable to create 2D canvas context for page ${pageNumber}.`);
          }

          await page.render({
            canvas: canvas as HTMLCanvasElement,
            canvasContext: context,
            viewport,
          }).promise;

          const blob = await resolved.deps.canvasToWebpBlob(canvas, resolved.quality);

          pages.push({
            pageNumber,
            blob,
            width,
            height,
            byteSize: blob.size,
            sourceName: `${file.name}#page-${pageNumber}`,
          });

          resolved.onPageProgress?.({
            completedPages: pageNumber,
            totalPages,
            currentPageNumber: pageNumber,
          });
        } finally {
          resolved.deps.releaseCanvas(canvas);
        }
      } finally {
        if (typeof page.cleanup === "function") {
          page.cleanup();
        }
      }
    }

    return pages;
  } finally {
    if (typeof pdf.destroy === "function") {
      await pdf.destroy();
    }
  }
}

export async function splitImagesToWebpPages(
  files: readonly File[],
  options: SplitOptions = {},
): Promise<SplitPage[]> {
  const resolved = resolveOptions(options);
  assertBrowserRuntime(resolved.deps);
  assertNotAborted(resolved.signal);

  if (files.length === 0) {
    throw new Error("Select at least one image file.");
  }
  if (files.length > resolved.maxPages) {
    throw new Error(
      `Chapters support at most ${resolved.maxPages} pages (selected ${files.length}).`,
    );
  }

  const sortedFiles = sortFilesNaturally(files);
  const totalPages = sortedFiles.length;
  const pages: SplitPage[] = [];

  for (let index = 0; index < sortedFiles.length; index += 1) {
    assertNotAborted(resolved.signal);
    const file = sortedFiles[index];
    if (!file) {
      continue;
    }

    const pageNumber = index + 1;
    const decoded = await resolved.deps.decodeImage(file);

    try {
      const { width, height } = computeScaledDimensions(
        decoded.width,
        decoded.height,
        resolved.maxDimension,
      );

      const canvas = resolved.deps.createCanvas(width, height);
      try {
        const context = canvas.getContext("2d");
        if (!context) {
          throw new Error(`Unable to create 2D canvas context for "${file.name}".`);
        }

        context.drawImage(decoded.source, 0, 0, width, height);
        const blob = await resolved.deps.canvasToWebpBlob(canvas, resolved.quality);

        pages.push({
          pageNumber,
          blob,
          width,
          height,
          byteSize: blob.size,
          sourceName: file.name,
        });

        resolved.onPageProgress?.({
          completedPages: pageNumber,
          totalPages,
          currentPageNumber: pageNumber,
        });
      } finally {
        resolved.deps.releaseCanvas(canvas);
      }
    } finally {
      decoded.close?.();
    }
  }

  return pages;
}

export async function splitUploadFilesToWebpPages(
  files: readonly File[],
  options: SplitOptions = {},
): Promise<SplitPage[]> {
  const deps = resolveDeps(options.deps);
  assertBrowserRuntime(deps);

  const classified = classifyUploadFiles(files, { maxPages: options.maxPages });
  if (!classified.ok) {
    throw new Error(classified.error);
  }

  if (classified.kind === "pdf") {
    return splitPdfToWebpPages(classified.file, options);
  }

  return splitImagesToWebpPages(classified.files, options);
}
