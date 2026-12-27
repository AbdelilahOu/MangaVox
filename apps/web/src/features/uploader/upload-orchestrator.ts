import { type SplitOptions, type SplitPage, splitUploadFilesToWebpPages } from "~/lib/pdf-splitter";
import { client } from "~/utils/orpc";

export type ReadingDirection = "rtl" | "ltr";

export type UploadStage =
  | "idle"
  | "creating"
  | "splitting"
  | "registering"
  | "uploading"
  | "completing"
  | "queuing"
  | "queued"
  | "error";

export interface UploadFormValues {
  volumeTitle: string;
  chapterTitle: string;
  chapterNumber: number;
  readingDirection: ReadingDirection;
}

export interface UploadProgressState {
  stage: UploadStage;
  completedPages: number;
  totalPages: number;
  percent: number;
  message: string;
}

export interface UploadResult {
  volumeId: string;
  chapterId: string;
  pageCount: number;
  workflowInstanceId?: string;
}

export interface UploadApiClient {
  createVolume(input: {
    title: string;
    readingDirection: ReadingDirection;
  }): Promise<{ id: string; title: string; readingDirection: ReadingDirection }>;
  createChapter(input: {
    volumeId: string;
    title: string;
    chapterNumber: number;
  }): Promise<{ id: string; volumeId: string; title: string; chapterNumber: number }>;
  registerPages(input: { chapterId: string; pageCount: number }): Promise<{
    chapterId: string;
    pageCount: number;
    pages: Array<{ id: string; pageNumber: number; uploadUrl: string }>;
  }>;
  uploadPage(input: {
    pageId: string;
    uploadUrl: string;
    blob: Blob;
    width: number;
    height: number;
    signal?: AbortSignal;
  }): Promise<void>;
  completeUpload(input: { chapterId: string }): Promise<{ id: string; status: string }>;
  startChapterParse(input: {
    chapterId: string;
  }): Promise<{ chapterId: string; status: string; workflowInstanceId?: string }>;
}

export interface RunChapterUploadOptions {
  files: readonly File[];
  form: UploadFormValues;
  apiClient?: UploadApiClient;
  splitFiles?: (files: readonly File[], options?: SplitOptions) => Promise<SplitPage[]>;
  splitOptions?: Omit<SplitOptions, "onPageProgress" | "signal">;
  uploadConcurrency?: number;
  signal?: AbortSignal;
  onProgress?: (state: UploadProgressState) => void;
}

export const DEFAULT_UPLOAD_CONCURRENCY = 3;

export function createDefaultUploadApiClient(fetchImpl: typeof fetch = fetch): UploadApiClient {
  return {
    createVolume: (input) => client.volumes.createVolume(input),
    createChapter: (input) => client.volumes.createChapter(input),
    registerPages: (input) => client.volumes.registerPages(input),
    async uploadPage(input) {
      const response = await fetchImpl(input.uploadUrl, {
        method: "PUT",
        credentials: "include",
        headers: {
          "Content-Type": "image/webp",
          "X-Page-Width": String(Math.round(input.width)),
          "X-Page-Height": String(Math.round(input.height)),
        },
        body: input.blob,
        signal: input.signal,
      });

      if (!response.ok) {
        let detail = `Failed to upload page (${response.status}).`;
        try {
          const payload = (await response.json()) as { message?: string };
          if (payload?.message) {
            detail = payload.message;
          }
        } catch {
          // Ignore non-JSON error bodies
        }
        throw new Error(detail);
      }
    },
    completeUpload: (input) => client.volumes.completeUpload(input),
    startChapterParse: (input) => client.analysis.startChapterParse(input),
  };
}

export function deriveDefaultVolumeTitle(files: readonly File[]): string {
  const first = files[0];
  if (!first) {
    return "";
  }
  const withoutExt = first.name.replace(/\.[^.]+$/, "");
  const cleaned = withoutExt.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return cleaned.slice(0, 200);
}

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException("Upload was cancelled.", "AbortError");
  }
}

async function runWithConcurrency<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  const limit = Math.max(1, Math.min(Math.floor(concurrency), items.length));
  let nextIndex = 0;
  let firstError: unknown = null;

  const workers = Array.from({ length: limit }, async () => {
    while (nextIndex < items.length) {
      if (firstError !== null || signal?.aborted) {
        return;
      }
      const currentIndex = nextIndex;
      nextIndex += 1;
      const item = items[currentIndex];
      if (item === undefined) {
        return;
      }
      try {
        await worker(item);
      } catch (error) {
        if (firstError === null) {
          firstError = error;
        }
        return;
      }
    }
  });

  await Promise.all(workers);

  if (firstError !== null) {
    throw firstError;
  }
  assertNotAborted(signal);
}

export async function runChapterUpload(options: RunChapterUploadOptions): Promise<UploadResult> {
  const api = options.apiClient ?? createDefaultUploadApiClient();
  const splitFiles = options.splitFiles ?? splitUploadFilesToWebpPages;
  const concurrency = options.uploadConcurrency ?? DEFAULT_UPLOAD_CONCURRENCY;
  const emit = (state: UploadProgressState) => {
    options.onProgress?.(state);
  };

  assertNotAborted(options.signal);

  emit({
    stage: "creating",
    completedPages: 0,
    totalPages: 0,
    percent: 5,
    message: "Creating private volume and chapter...",
  });

  const volume = await api.createVolume({
    title: options.form.volumeTitle.trim(),
    readingDirection: options.form.readingDirection,
  });

  assertNotAborted(options.signal);

  const chapter = await api.createChapter({
    volumeId: volume.id,
    title: options.form.chapterTitle.trim(),
    chapterNumber: options.form.chapterNumber,
  });

  assertNotAborted(options.signal);

  emit({
    stage: "splitting",
    completedPages: 0,
    totalPages: 0,
    percent: 10,
    message: "Converting pages to WebP in your browser...",
  });

  const splitPages = await splitFiles(options.files, {
    ...options.splitOptions,
    signal: options.signal,
    onPageProgress: (progress) => {
      const ratio = progress.totalPages > 0 ? progress.completedPages / progress.totalPages : 0;
      emit({
        stage: "splitting",
        completedPages: progress.completedPages,
        totalPages: progress.totalPages,
        percent: Math.round(10 + ratio * 35),
        message: `Splitting page ${progress.completedPages} of ${progress.totalPages} to WebP...`,
      });
    },
  });

  const totalPages = splitPages.length;
  if (totalPages === 0) {
    throw new Error("No pages were produced from the selected files.");
  }

  assertNotAborted(options.signal);

  emit({
    stage: "registering",
    completedPages: 0,
    totalPages,
    percent: 48,
    message: `Registering ${totalPages} page ${totalPages === 1 ? "slot" : "slots"}...`,
  });

  const registered = await api.registerPages({
    chapterId: chapter.id,
    pageCount: totalPages,
  });

  const slotByPageNumber = new Map(registered.pages.map((slot) => [slot.pageNumber, slot]));
  const uploadTasks = splitPages.map((page) => {
    const slot = slotByPageNumber.get(page.pageNumber);
    if (!slot) {
      throw new Error(`Missing upload slot for page ${page.pageNumber}.`);
    }
    return { page, slot };
  });

  let uploadedPages = 0;

  emit({
    stage: "uploading",
    completedPages: 0,
    totalPages,
    percent: 50,
    message: `Uploading 0 of ${totalPages} WebP pages...`,
  });

  await runWithConcurrency(
    uploadTasks,
    concurrency,
    async ({ page, slot }) => {
      await api.uploadPage({
        pageId: slot.id,
        uploadUrl: slot.uploadUrl || `/api/media/pages/${slot.id}`,
        blob: page.blob,
        width: page.width,
        height: page.height,
        signal: options.signal,
      });

      uploadedPages += 1;
      const ratio = uploadedPages / totalPages;
      emit({
        stage: "uploading",
        completedPages: uploadedPages,
        totalPages,
        percent: Math.round(50 + ratio * 40),
        message: `Uploaded ${uploadedPages} of ${totalPages} WebP pages...`,
      });
    },
    options.signal,
  );

  emit({
    stage: "completing",
    completedPages: totalPages,
    totalPages,
    percent: 93,
    message: "Finalizing chapter upload...",
  });

  await api.completeUpload({ chapterId: chapter.id });

  assertNotAborted(options.signal);

  emit({
    stage: "queuing",
    completedPages: totalPages,
    totalPages,
    percent: 97,
    message: "Queuing vision panel & dialogue analysis...",
  });

  const parsed = await api.startChapterParse({ chapterId: chapter.id });

  emit({
    stage: "queued",
    completedPages: totalPages,
    totalPages,
    percent: 100,
    message: `Queued ${totalPages} ${totalPages === 1 ? "page" : "pages"} for parsing.`,
  });

  return {
    volumeId: volume.id,
    chapterId: chapter.id,
    pageCount: totalPages,
    workflowInstanceId: parsed.workflowInstanceId,
  };
}
