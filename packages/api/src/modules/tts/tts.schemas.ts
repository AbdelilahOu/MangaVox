import { z } from "zod";

export const DEFAULT_TTS_MODEL_ID = "eleven_multilingual_v2";
export const DEFAULT_NARRATOR_VOICE_ID = "JBFqnCBsd6RMkjVDRZzb";
export const DEFAULT_FALLBACK_VOICE_ID = "EXAVITQu4vr4xnSDxMaL";

export const AUDIO_MPEG_CONTENT_TYPE = "audio/mpeg";
export const TIMING_JSON_CONTENT_TYPE = "application/json";

export const DEFAULT_MONTHLY_CHAR_LIMIT = 50_000;
export const DEFAULT_MONTHLY_PAGE_LIMIT = 100;

export const characterTimingSchema = z
  .object({
    character: z.string().min(1),
    startMs: z.number().int().min(0),
    endMs: z.number().int().min(0),
  })
  .strict()
  .refine((entry) => entry.endMs >= entry.startMs, {
    message: "Character timing endMs must be greater than or equal to startMs",
    path: ["endMs"],
  });

export type CharacterTiming = z.infer<typeof characterTimingSchema>;

export const wordTimingSchema = z
  .object({
    word: z.string().min(1),
    startMs: z.number().int().min(0),
    endMs: z.number().int().min(0),
  })
  .strict()
  .refine((entry) => entry.endMs >= entry.startMs, {
    message: "Word timing endMs must be greater than or equal to startMs",
    path: ["endMs"],
  });

export type WordTiming = z.infer<typeof wordTimingSchema>;

export const audioTimingSchema = z
  .object({
    durationMs: z.number().int().min(0),
    wordTimings: z.array(wordTimingSchema),
    characterTimings: z.array(characterTimingSchema).optional(),
  })
  .strict();

export type AudioTiming = z.infer<typeof audioTimingSchema>;

export const audioWorkflowParamsSchema = z
  .object({
    chapterId: z.string().trim().min(1),
    userId: z.string().trim().min(1),
    bubbleIds: z.array(z.string().trim().min(1)).min(1).optional(),
  })
  .strict();

export type AudioWorkflowParams = z.infer<typeof audioWorkflowParamsSchema>;

export const startChapterAudioInput = z
  .object({
    chapterId: z.string().trim().min(1),
  })
  .strict();

export type StartChapterAudioInput = z.infer<typeof startChapterAudioInput>;

export const getChapterAudioInput = z
  .object({
    chapterId: z.string().trim().min(1),
  })
  .strict();

export type GetChapterAudioInput = z.infer<typeof getChapterAudioInput>;

export const retryBubbleAudioInput = z
  .object({
    speechBubbleId: z.string().trim().min(1),
  })
  .strict();

export type RetryBubbleAudioInput = z.infer<typeof retryBubbleAudioInput>;

export type TtsContentHashInput = {
  text: string;
  voiceId: string;
  emotion?: string | null;
  modelId: string;
};

export function normalizeEmotionTag(emotion?: string | null): string {
  return (emotion ?? "").trim().toLowerCase();
}

/**
 * Computes a deterministic SHA-256 hex digest over `(text, voiceId, emotion, modelId)`
 * using Web Crypto so identical dialogue lines reuse cached R2 audio without re-billing.
 */
export async function computeTtsContentHash(input: TtsContentHashInput): Promise<string> {
  const canonicalPayload = JSON.stringify({
    text: input.text.trim(),
    voiceId: input.voiceId.trim(),
    emotion: normalizeEmotionTag(input.emotion),
    modelId: input.modelId.trim(),
  });

  const encoded = new TextEncoder().encode(canonicalPayload);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  const bytes = new Uint8Array(digest);

  let hex = "";
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

export function buildAudioR2Key(userId: string, contentHash: string): string {
  return `users/${userId}/audio/${contentHash}.mp3`;
}

export function buildTimingR2Key(userId: string, contentHash: string): string {
  return `users/${userId}/audio/${contentHash}.timing.json`;
}

export function buildAudioMediaUrl(audioAssetId: string): string {
  return `/api/media/audio/${audioAssetId}`;
}

export function buildAudioTimingUrl(audioAssetId: string): string {
  return `/api/media/audio/${audioAssetId}/timing`;
}
