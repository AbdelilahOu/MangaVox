import { z } from "zod";

export const VOICE_GENDERS = ["male", "female", "neutral"] as const;
export type VoiceGender = (typeof VOICE_GENDERS)[number];

export const voiceProfileSchema = z
  .object({
    voiceId: z.string().min(1),
    name: z.string().min(1),
    gender: z.enum(VOICE_GENDERS),
    tone: z.string().min(1),
    description: z.string().min(1),
    isNarratorDefault: z.boolean(),
    previewUrl: z.string().url().nullable().optional(),
  })
  .strict();

export type VoiceProfile = z.infer<typeof voiceProfileSchema>;

export const listVolumeCharactersInputSchema = z
  .object({
    volumeId: z.string().min(1),
  })
  .strict();

export type ListVolumeCharactersInput = z.infer<typeof listVolumeCharactersInputSchema>;

export const volumeCharacterRosterItemSchema = z
  .object({
    id: z.string().min(1),
    volumeId: z.string().min(1),
    name: z.string().min(1),
    description: z.string().nullable(),
    voiceId: z.string().nullable(),
    bubbleCount: z.number().int().nonnegative(),
  })
  .strict();

export type VolumeCharacterRosterItem = z.infer<typeof volumeCharacterRosterItemSchema>;

export const assignCharacterVoiceInputSchema = z
  .object({
    characterId: z.string().min(1),
    voiceId: z.string().min(1).nullable(),
  })
  .strict();

export type AssignCharacterVoiceInput = z.infer<typeof assignCharacterVoiceInputSchema>;

export const autoCastVolumeInputSchema = z
  .object({
    volumeId: z.string().min(1),
    overwrite: z.boolean().default(false),
  })
  .strict();

export type AutoCastVolumeInput = z.infer<typeof autoCastVolumeInputSchema>;
