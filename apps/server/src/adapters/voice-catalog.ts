import {
  DEFAULT_CURATED_VOICES,
  type VoiceCatalogPort,
} from "@MangaVox/api/modules/voices/voices.ports";
import type { VoiceGender, VoiceProfile } from "@MangaVox/api/modules/voices/voices.schemas";

const ELEVENLABS_VOICES_URL = "https://api.elevenlabs.io/v1/voices";

type ElevenLabsVoiceApiItem = {
  voice_id?: string;
  name?: string;
  description?: string | null;
  preview_url?: string | null;
  labels?: Record<string, string | undefined>;
};

type ElevenLabsVoicesApiResponse = {
  voices?: ElevenLabsVoiceApiItem[];
};

export type VoiceCatalogAdapterOptions = {
  apiKey?: string;
  useLiveCatalog?: boolean;
  fetchImpl?: typeof fetch;
};

function normalizeGender(raw?: string): VoiceGender {
  const value = raw?.trim().toLowerCase();
  if (value === "male" || value === "female") {
    return value;
  }
  return "neutral";
}

export async function fetchElevenLabsVoices(options: {
  apiKey: string;
  fetchImpl?: typeof fetch;
}): Promise<VoiceProfile[]> {
  const fetcher = options.fetchImpl ?? fetch;
  const response = await fetcher(ELEVENLABS_VOICES_URL, {
    method: "GET",
    headers: {
      "xi-api-key": options.apiKey,
      accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`ElevenLabs voices request failed with status ${response.status}`);
  }

  const payload = (await response.json()) as ElevenLabsVoicesApiResponse;
  const rawVoices = Array.isArray(payload.voices) ? payload.voices : [];
  const defaultNarratorId = DEFAULT_CURATED_VOICES.find((v) => v.isNarratorDefault)?.voiceId;

  const mapped: VoiceProfile[] = [];
  for (const item of rawVoices) {
    if (!item.voice_id || !item.name) {
      continue;
    }
    const labels = item.labels ?? {};
    const tone = labels.description ?? labels.use_case ?? labels.accent ?? "expressive";
    const description =
      item.description?.trim() ||
      [labels.age, labels.accent, labels.use_case].filter(Boolean).join(", ") ||
      `${item.name} ElevenLabs voice`;

    mapped.push({
      voiceId: item.voice_id,
      name: item.name,
      gender: normalizeGender(labels.gender),
      tone,
      description,
      isNarratorDefault: item.voice_id === defaultNarratorId,
      previewUrl: item.preview_url ?? null,
    });
  }

  if (mapped.length === 0) {
    return DEFAULT_CURATED_VOICES.map((voice) => ({ ...voice }));
  }

  if (!mapped.some((voice) => voice.isNarratorDefault)) {
    mapped[0] = { ...mapped[0]!, isNarratorDefault: true };
  }

  return mapped;
}

export function createVoiceCatalogAdapter(
  options: VoiceCatalogAdapterOptions = {},
): VoiceCatalogPort {
  return {
    async listVoices() {
      if (options.useLiveCatalog && options.apiKey && options.apiKey.trim().length > 0) {
        try {
          return await fetchElevenLabsVoices({
            apiKey: options.apiKey,
            fetchImpl: options.fetchImpl,
          });
        } catch {
          return DEFAULT_CURATED_VOICES.map((voice) => ({ ...voice }));
        }
      }
      return DEFAULT_CURATED_VOICES.map((voice) => ({ ...voice }));
    },
  };
}
