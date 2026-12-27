import { CHAPTER_AUDIO_STATUSES, CHAPTER_STATUSES, PAGE_STATUSES } from "@MangaVox/db/schema/manga";
import { z } from "zod";

import { normalizedBoxSchema } from "../analysis/analysis.schemas";
import { entityIdSchema, readingDirectionSchema } from "../volumes/volumes.schemas";

export const PLAYBACK_BUBBLE_AUDIO_STATUSES = ["idle", "pending", "ready", "failed"] as const;
export const playbackBubbleAudioStatusSchema = z.enum(PLAYBACK_BUBBLE_AUDIO_STATUSES);
export type PlaybackBubbleAudioStatus = z.infer<typeof playbackBubbleAudioStatusSchema>;

export const getChapterPlaybackManifestInputSchema = z
  .object({
    chapterId: entityIdSchema,
  })
  .strict();

export type GetChapterPlaybackManifestInput = z.infer<typeof getChapterPlaybackManifestInputSchema>;

export const updateVolumeReadingDirectionInputSchema = z
  .object({
    volumeId: entityIdSchema,
    readingDirection: readingDirectionSchema,
  })
  .strict();

export type UpdateVolumeReadingDirectionInput = z.infer<
  typeof updateVolumeReadingDirectionInputSchema
>;

export const playbackBubbleAudioSchema = z
  .object({
    status: playbackBubbleAudioStatusSchema,
    audioAssetId: z.string().nullable(),
    audioUrl: z.string().nullable(),
    timingUrl: z.string().nullable(),
    durationMs: z.number().int().min(0).nullable(),
    errorMessage: z.string().nullable(),
  })
  .strict();

export type PlaybackBubbleAudio = z.infer<typeof playbackBubbleAudioSchema>;

export const playbackBubbleSchema = z
  .object({
    id: entityIdSchema,
    panelId: entityIdSchema,
    pageId: entityIdSchema,
    orderIndex: z.number().int().min(0),
    box: normalizedBoxSchema,
    text: z.string(),
    speakerName: z.string().nullable(),
    characterId: z.string().nullable(),
    emotion: z.string().nullable(),
    isNarration: z.boolean(),
    audio: playbackBubbleAudioSchema,
  })
  .strict();

export type PlaybackBubble = z.infer<typeof playbackBubbleSchema>;

export const playbackPanelSchema = z
  .object({
    id: entityIdSchema,
    orderIndex: z.number().int().min(0),
    box: normalizedBoxSchema,
    bubbles: z.array(playbackBubbleSchema),
  })
  .strict();

export type PlaybackPanel = z.infer<typeof playbackPanelSchema>;

export const playbackPageSchema = z
  .object({
    id: entityIdSchema,
    pageNumber: z.number().int().min(1),
    imageUrl: z.string().min(1),
    width: z.number().int().min(1).nullable(),
    height: z.number().int().min(1).nullable(),
    status: z.enum(PAGE_STATUSES),
    errorMessage: z.string().nullable(),
    panels: z.array(playbackPanelSchema),
  })
  .strict();

export type PlaybackPage = z.infer<typeof playbackPageSchema>;

export const playbackVolumeSummarySchema = z
  .object({
    id: entityIdSchema,
    title: z.string(),
    readingDirection: readingDirectionSchema,
  })
  .strict();

export type PlaybackVolumeSummary = z.infer<typeof playbackVolumeSummarySchema>;

export const playbackChapterSummarySchema = z
  .object({
    id: entityIdSchema,
    title: z.string(),
    chapterNumber: z.number().int().min(1),
    status: z.enum(CHAPTER_STATUSES),
    audioStatus: z.enum(CHAPTER_AUDIO_STATUSES),
    pageCount: z.number().int().min(0),
    errorMessage: z.string().nullable(),
    audioErrorMessage: z.string().nullable(),
  })
  .strict();

export type PlaybackChapterSummary = z.infer<typeof playbackChapterSummarySchema>;

export const chapterPlaybackManifestSchema = z
  .object({
    volume: playbackVolumeSummarySchema,
    chapter: playbackChapterSummarySchema,
    pages: z.array(playbackPageSchema),
  })
  .strict();

export type ChapterPlaybackManifest = z.infer<typeof chapterPlaybackManifestSchema>;

export const updateVolumeReadingDirectionOutputSchema = playbackVolumeSummarySchema;
export type UpdateVolumeReadingDirectionOutput = z.infer<
  typeof updateVolumeReadingDirectionOutputSchema
>;
