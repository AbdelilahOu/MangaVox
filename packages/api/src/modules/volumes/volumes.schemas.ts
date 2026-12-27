import { CHAPTER_STATUSES, PAGE_STATUSES, READING_DIRECTIONS } from "@MangaVox/db/schema/manga";
import { z } from "zod";

export const WEBP_CONTENT_TYPE = "image/webp";
export const MAX_PAGE_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MiB
export const MAX_PAGES_PER_CHAPTER = 500;
export const MAX_IMAGE_DIMENSION = 20_000;

export const readingDirectionSchema = z.enum(READING_DIRECTIONS);
export const chapterStatusSchema = z.enum(CHAPTER_STATUSES);
export const pageStatusSchema = z.enum(PAGE_STATUSES);

export const entityIdSchema = z.string().trim().min(1).max(128);

export const createVolumeInputSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    readingDirection: readingDirectionSchema.optional().default("rtl"),
  })
  .strict();

export const getVolumeInputSchema = z
  .object({
    volumeId: entityIdSchema,
  })
  .strict();

export const deleteVolumeInputSchema = z
  .object({
    volumeId: entityIdSchema,
  })
  .strict();

export const createChapterInputSchema = z
  .object({
    volumeId: entityIdSchema,
    title: z.string().trim().min(1).max(200),
    chapterNumber: z.number().int().min(1).max(10_000),
  })
  .strict();

export const getChapterInputSchema = z
  .object({
    chapterId: entityIdSchema,
  })
  .strict();

export const deleteChapterInputSchema = z
  .object({
    chapterId: entityIdSchema,
  })
  .strict();

export const registerPagesInputSchema = z
  .object({
    chapterId: entityIdSchema,
    pageCount: z.number().int().min(1).max(MAX_PAGES_PER_CHAPTER),
  })
  .strict();

export const markPageUploadedInputSchema = z
  .object({
    pageId: entityIdSchema,
    byteSize: z.number().int().min(1).max(MAX_PAGE_IMAGE_BYTES),
    width: z.number().int().min(1).max(MAX_IMAGE_DIMENSION).optional(),
    height: z.number().int().min(1).max(MAX_IMAGE_DIMENSION).optional(),
  })
  .strict();

export const completeUploadInputSchema = z
  .object({
    chapterId: entityIdSchema,
  })
  .strict();

export type CreateVolumeInput = z.infer<typeof createVolumeInputSchema>;
export type GetVolumeInput = z.infer<typeof getVolumeInputSchema>;
export type DeleteVolumeInput = z.infer<typeof deleteVolumeInputSchema>;
export type CreateChapterInput = z.infer<typeof createChapterInputSchema>;
export type GetChapterInput = z.infer<typeof getChapterInputSchema>;
export type DeleteChapterInput = z.infer<typeof deleteChapterInputSchema>;
export type RegisterPagesInput = z.infer<typeof registerPagesInputSchema>;
export type MarkPageUploadedInput = z.infer<typeof markPageUploadedInputSchema>;
export type CompleteUploadInput = z.infer<typeof completeUploadInputSchema>;

export type PageR2KeyParams = {
  userId: string;
  volumeId: string;
  chapterId: string;
  pageNumber: number;
};

export function buildPageR2Key(params: PageR2KeyParams): string {
  return `users/${params.userId}/volumes/${params.volumeId}/chapters/${params.chapterId}/pages/${params.pageNumber}.webp`;
}

export function buildPageMediaPath(pageId: string): string {
  return `/api/media/pages/${pageId}`;
}

export type WebpValidationErrorCode =
  | "UNSUPPORTED_MEDIA_TYPE"
  | "PAYLOAD_TOO_LARGE"
  | "BAD_REQUEST";

export type WebpValidationResult =
  | {
      ok: true;
      byteSize: number;
    }
  | {
      ok: false;
      code: WebpValidationErrorCode;
      message: string;
    };

export function hasWebpMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 12) {
    return false;
  }

  // RIFF....WEBP
  return (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  );
}

export function validateWebpUpload(params: {
  contentType: string | null | undefined;
  bytes: Uint8Array;
  maxBytes?: number;
}): WebpValidationResult {
  const maxBytes = params.maxBytes ?? MAX_PAGE_IMAGE_BYTES;
  const normalizedMime = params.contentType?.split(";")[0]?.trim().toLowerCase() ?? "";

  if (normalizedMime !== WEBP_CONTENT_TYPE) {
    return {
      ok: false,
      code: "UNSUPPORTED_MEDIA_TYPE",
      message: `Content-Type must be ${WEBP_CONTENT_TYPE}.`,
    };
  }

  if (params.bytes.byteLength === 0) {
    return {
      ok: false,
      code: "BAD_REQUEST",
      message: "Uploaded image payload is empty.",
    };
  }

  if (params.bytes.byteLength > maxBytes) {
    return {
      ok: false,
      code: "PAYLOAD_TOO_LARGE",
      message: `Uploaded image exceeds the maximum allowed size of ${maxBytes} bytes.`,
    };
  }

  if (!hasWebpMagicBytes(params.bytes)) {
    return {
      ok: false,
      code: "BAD_REQUEST",
      message: "Uploaded payload does not have valid WebP magic bytes.",
    };
  }

  return {
    ok: true,
    byteSize: params.bytes.byteLength,
  };
}

export function parseOptionalPositiveIntHeader(
  value: string | null | undefined,
): number | undefined {
  if (!value) {
    return undefined;
  }
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    return undefined;
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_IMAGE_DIMENSION) {
    return undefined;
  }
  return parsed;
}
