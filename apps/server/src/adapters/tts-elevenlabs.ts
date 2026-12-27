import type {
  TtsPort,
  TtsSynthesizeInput,
  TtsSynthesizeResult,
} from "@MangaVox/api/modules/tts/tts.ports";
import {
  AUDIO_MPEG_CONTENT_TYPE,
  DEFAULT_TTS_MODEL_ID,
  audioTimingSchema,
  normalizeEmotionTag,
  type AudioTiming,
  type CharacterTiming,
  type WordTiming,
} from "@MangaVox/api/modules/tts/tts.schemas";

const ELEVENLABS_API_BASE_URL = "https://api.elevenlabs.io/v1";
const ELEVENLABS_OUTPUT_FORMAT = "mp3_44100_128";

export type ElevenLabsTtsAdapterOptions = {
  apiKey: string;
  defaultModelId?: string;
  fetchImpl?: typeof fetch;
};

type ElevenLabsAlignment = {
  characters?: string[];
  character_start_times_seconds?: number[];
  character_end_times_seconds?: number[];
};

type ElevenLabsTimestampsResponse = {
  audio_base64?: string;
  alignment?: ElevenLabsAlignment | null;
  normalized_alignment?: ElevenLabsAlignment | null;
};

type ElevenLabsVoiceSettings = {
  stability: number;
  similarity_boost: number;
  style: number;
  use_speaker_boost: boolean;
};

function mapEmotionToVoiceSettings(emotion?: string | null): ElevenLabsVoiceSettings {
  const normalized = normalizeEmotionTag(emotion);

  switch (normalized) {
    case "angry":
    case "shout":
    case "furious":
      return {
        stability: 0.3,
        similarity_boost: 0.8,
        style: 0.7,
        use_speaker_boost: true,
      };
    case "excited":
    case "happy":
    case "joy":
      return {
        stability: 0.4,
        similarity_boost: 0.78,
        style: 0.55,
        use_speaker_boost: true,
      };
    case "sad":
    case "whisper":
    case "scared":
    case "fear":
      return {
        stability: 0.65,
        similarity_boost: 0.75,
        style: 0.35,
        use_speaker_boost: true,
      };
    default:
      return {
        stability: 0.5,
        similarity_boost: 0.75,
        style: 0.2,
        use_speaker_boost: true,
      };
  }
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function secondsToMs(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return 0;
  }
  return Math.round(seconds * 1000);
}

export function normalizeElevenLabsAlignment(alignment?: ElevenLabsAlignment | null): AudioTiming {
  const characters = alignment?.characters ?? [];
  const startTimes = alignment?.character_start_times_seconds ?? [];
  const endTimes = alignment?.character_end_times_seconds ?? [];

  const length = Math.min(characters.length, startTimes.length, endTimes.length);
  const characterTimings: CharacterTiming[] = [];
  const wordTimings: WordTiming[] = [];

  let currentWord = "";
  let currentWordStartMs = 0;
  let currentWordEndMs = 0;
  let maxEndMs = 0;

  const flushWord = () => {
    if (currentWord.length > 0) {
      wordTimings.push({
        word: currentWord,
        startMs: currentWordStartMs,
        endMs: Math.max(currentWordStartMs, currentWordEndMs),
      });
      currentWord = "";
      currentWordStartMs = 0;
      currentWordEndMs = 0;
    }
  };

  for (let i = 0; i < length; i += 1) {
    const ch = characters[i] ?? "";
    const startMs = secondsToMs(startTimes[i] ?? 0);
    const rawEndMs = secondsToMs(endTimes[i] ?? 0);
    const endMs = Math.max(startMs, rawEndMs);

    if (endMs > maxEndMs) {
      maxEndMs = endMs;
    }

    if (ch.length > 0) {
      characterTimings.push({
        character: ch,
        startMs,
        endMs,
      });
    }

    if (ch.trim().length === 0) {
      flushWord();
      continue;
    }

    if (currentWord.length === 0) {
      currentWord = ch;
      currentWordStartMs = startMs;
      currentWordEndMs = endMs;
    } else {
      currentWord += ch;
      currentWordEndMs = Math.max(currentWordEndMs, endMs);
    }
  }

  flushWord();

  return audioTimingSchema.parse({
    durationMs: maxEndMs,
    wordTimings,
    characterTimings,
  });
}

export function createElevenLabsTtsAdapter(options: ElevenLabsTtsAdapterOptions): TtsPort {
  const configuredApiKey = options.apiKey.trim();
  const defaultModelId = options.defaultModelId ?? DEFAULT_TTS_MODEL_ID;
  const fetchImpl = options.fetchImpl ?? fetch;

  return {
    async synthesizeWithTimestamps(input: TtsSynthesizeInput): Promise<TtsSynthesizeResult> {
      const apiKey = (input.apiKeyOverride ?? configuredApiKey).trim();
      if (!apiKey) {
        throw new Error("ELEVENLABS_API_KEY is not configured");
      }

      const voiceId = input.voiceId.trim();
      if (!voiceId) {
        throw new Error("ElevenLabs voiceId is required");
      }

      const endpoint = `${ELEVENLABS_API_BASE_URL}/text-to-speech/${encodeURIComponent(
        voiceId,
      )}/with-timestamps?output_format=${ELEVENLABS_OUTPUT_FORMAT}`;

      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "xi-api-key": apiKey,
        },
        body: JSON.stringify({
          text: input.text,
          model_id: input.modelId || defaultModelId,
          voice_settings: mapEmotionToVoiceSettings(input.emotion),
        }),
      });

      if (!response.ok) {
        throw new Error(`ElevenLabs TTS request failed with status ${response.status}`);
      }

      const payload = (await response.json()) as ElevenLabsTimestampsResponse;
      if (!payload.audio_base64) {
        throw new Error("ElevenLabs TTS response did not include audio payload");
      }

      const audioBytes = base64ToUint8Array(payload.audio_base64);
      const timing = normalizeElevenLabsAlignment(
        payload.normalized_alignment ?? payload.alignment,
      );

      return {
        audioBytes,
        contentType: AUDIO_MPEG_CONTENT_TYPE,
        timing,
      };
    },
  };
}
