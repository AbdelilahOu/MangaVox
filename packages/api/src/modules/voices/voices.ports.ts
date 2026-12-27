import type { VoiceProfile } from "./voices.schemas";

export interface VoiceCatalogPort {
  listVoices(): Promise<VoiceProfile[]>;
}

export const DEFAULT_CURATED_VOICES: readonly VoiceProfile[] = [
  {
    voiceId: "JBFqnCBsd6RMkjVDRZzb",
    name: "George",
    gender: "male",
    tone: "warm-narrator",
    description: "Warm, grounded British narrator voice suited for story narration and exposition.",
    isNarratorDefault: true,
    previewUrl: null,
  },
  {
    voiceId: "21m00Tcm4TlvDq8ikWAM",
    name: "Rachel",
    gender: "female",
    tone: "calm-expressive",
    description:
      "Clear, expressive young woman voice suited for protagonists and emotional dialogue.",
    isNarratorDefault: false,
    previewUrl: null,
  },
  {
    voiceId: "pNInz6obpgDQGcFmaJgB",
    name: "Adam",
    gender: "male",
    tone: "deep-commanding",
    description: "Deep, authoritative male voice suited for mentors, rivals, and dramatic leads.",
    isNarratorDefault: false,
    previewUrl: null,
  },
  {
    voiceId: "EXAVITQu4vr4xnSDxMaL",
    name: "Bella",
    gender: "female",
    tone: "soft-warm",
    description: "Soft, empathetic voice suited for gentle leads, confidants, and inner thoughts.",
    isNarratorDefault: false,
    previewUrl: null,
  },
  {
    voiceId: "ErXwobaYiN019PkySvjV",
    name: "Antoni",
    gender: "male",
    tone: "energetic-youthful",
    description: "Well-rounded, energetic young male voice suited for shonen protagonists.",
    isNarratorDefault: false,
    previewUrl: null,
  },
  {
    voiceId: "MF3mGyEYCl7XYWbV9V6O",
    name: "Elli",
    gender: "female",
    tone: "bright-spirited",
    description: "Bright, spirited voice suited for energetic sidekicks and comedic banter.",
    isNarratorDefault: false,
    previewUrl: null,
  },
  {
    voiceId: "TxGEqnHWrfWFTfGW9XjX",
    name: "Josh",
    gender: "male",
    tone: "intense-gritty",
    description: "Deep, resonant voice with dramatic intensity for antagonists and battle scenes.",
    isNarratorDefault: false,
    previewUrl: null,
  },
  {
    voiceId: "XB0fDUnXU5powFXDhCwa",
    name: "Charlotte",
    gender: "female",
    tone: "cool-poised",
    description: "Cool, poised voice suited for strategists, mysterious figures, and villains.",
    isNarratorDefault: false,
    previewUrl: null,
  },
  {
    voiceId: "VR6AewLTigWG4xSOukaG",
    name: "Arnold",
    gender: "male",
    tone: "gruff-veteran",
    description: "Crisp, forceful voice suited for veteran fighters, elders, and commanders.",
    isNarratorDefault: false,
    previewUrl: null,
  },
  {
    voiceId: "2EiwWnXFnvU5JabPnv8n",
    name: "Clyde",
    gender: "neutral",
    tone: "raspy-character",
    description:
      "Distinctive raspy character voice suited for creatures, rogues, and eccentric cast.",
    isNarratorDefault: false,
    previewUrl: null,
  },
] as const;

export function getDefaultNarratorVoiceId(
  voices: readonly VoiceProfile[] = DEFAULT_CURATED_VOICES,
): string {
  const narrator = voices.find((voice) => voice.isNarratorDefault) ?? voices[0];
  return narrator?.voiceId ?? DEFAULT_CURATED_VOICES[0]!.voiceId;
}

export function createDefaultVoiceCatalog(): VoiceCatalogPort {
  return {
    async listVoices() {
      return DEFAULT_CURATED_VOICES.map((voice) => ({ ...voice }));
    },
  };
}
