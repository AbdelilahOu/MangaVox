import type {
  VisionParserInput,
  VisionParserPort,
} from "@MangaVox/api/modules/analysis/analysis.ports";
import {
  clampNormalizedBox,
  normalizePageAnalysisOrder,
  pageAnalysisSchema,
  type PageAnalysisResult,
} from "@MangaVox/api/modules/analysis/analysis.schemas";

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const GEMINI_API_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";

export type GeminiVisionAdapterOptions = {
  apiKey: string;
  model?: string;
  fetchImpl?: typeof fetch;
};

type GeminiGenerateContentPart = {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
};

type GeminiGenerateContentResponse = {
  candidates?: Array<{
    content?: {
      parts?: GeminiGenerateContentPart[];
    };
    finishReason?: string;
  }>;
};

function extractResponseText(payload: GeminiGenerateContentResponse): string {
  const parts = payload.candidates?.[0]?.content?.parts ?? [];
  return parts
    .filter((part): part is GeminiGenerateContentPart & { text: string } => {
      return !part.thought && typeof part.text === "string";
    })
    .map((part) => part.text)
    .join("")
    .trim();
}

const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    panels: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          box: {
            type: "OBJECT",
            properties: {
              x: { type: "INTEGER" },
              y: { type: "INTEGER" },
              w: { type: "INTEGER" },
              h: { type: "INTEGER" },
            },
            required: ["x", "y", "w", "h"],
          },
          bubbles: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                box: {
                  type: "OBJECT",
                  properties: {
                    x: { type: "INTEGER" },
                    y: { type: "INTEGER" },
                    w: { type: "INTEGER" },
                    h: { type: "INTEGER" },
                  },
                  required: ["x", "y", "w", "h"],
                },
                text: { type: "STRING" },
                speakerName: { type: "STRING", nullable: true },
                emotion: { type: "STRING", nullable: true },
                isNarration: { type: "BOOLEAN" },
              },
              required: ["box", "text", "speakerName", "emotion", "isNarration"],
            },
          },
        },
        required: ["box", "bubbles"],
      },
    },
  },
  required: ["panels"],
} as const;

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    parts.push(String.fromCharCode(...chunk));
  }
  return btoa(parts.join(""));
}

function buildVisionPrompt(input: Pick<VisionParserInput, "readingDirection" | "knownCharacters">) {
  const directionNote =
    input.readingDirection === "rtl"
      ? "right-to-left, top-to-bottom (traditional Japanese manga reading order)"
      : "left-to-right, top-to-bottom (Western comic reading order)";

  const knownList =
    input.knownCharacters.length > 0
      ? `Known characters in this volume (reuse these exact names when the same speaker appears): ${input.knownCharacters.join(", ")}.`
      : "No characters have been identified yet in this volume. Assign consistent short names when a character is named or visually identifiable, otherwise null.";

  return [
    "You are a manga page layout and dialogue analyzer.",
    `Analyze the provided manga page image using ${directionNote}.`,
    "Return JSON strictly matching the response schema with:",
    "1. Ordered `panels`, each with a normalized integer bounding box `{ x, y, w, h }` on a 0..1000 coordinate grid where (0,0) is top-left, x+w <= 1000, and y+h <= 1000.",
    "2. Within each panel, ordered `bubbles` (speech bubbles, thought bubbles, and narration captions), each with normalized `{ x, y, w, h }` in 0..1000, exact `text`, `speakerName` (string or null), `emotion` (short single-word tag like neutral, angry, excited, sad, scared, whisper, shout, or null), and `isNarration` (true for narration captions/boxes, false for character dialogue).",
    knownList,
    "If a page has no dialogue (e.g. cover or silent art), return the detected panels with empty `bubbles` arrays.",
  ].join("\n");
}

function clampRawAnalysisBoxes(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || !("panels" in raw)) {
    return raw;
  }
  const candidate = raw as { panels?: unknown };
  if (!Array.isArray(candidate.panels)) {
    return raw;
  }

  return {
    panels: candidate.panels.map((panelItem) => {
      if (!panelItem || typeof panelItem !== "object") {
        return panelItem;
      }
      const p = panelItem as {
        box?: { x: number; y: number; w: number; h: number };
        bubbles?: unknown[];
      };
      return {
        ...p,
        box:
          p.box &&
          typeof p.box.x === "number" &&
          typeof p.box.y === "number" &&
          typeof p.box.w === "number" &&
          typeof p.box.h === "number"
            ? clampNormalizedBox(p.box)
            : p.box,
        bubbles: Array.isArray(p.bubbles)
          ? p.bubbles.map((bubbleItem) => {
              if (!bubbleItem || typeof bubbleItem !== "object") {
                return bubbleItem;
              }
              const b = bubbleItem as {
                box?: { x: number; y: number; w: number; h: number };
              };
              return {
                ...b,
                box:
                  b.box &&
                  typeof b.box.x === "number" &&
                  typeof b.box.y === "number" &&
                  typeof b.box.w === "number" &&
                  typeof b.box.h === "number"
                    ? clampNormalizedBox(b.box)
                    : b.box,
              };
            })
          : p.bubbles,
      };
    }),
  };
}

export function createGeminiVisionParser(options: GeminiVisionAdapterOptions): VisionParserPort {
  const apiKey = options.apiKey.trim();
  const model = options.model ?? DEFAULT_GEMINI_MODEL;
  const fetchImpl = options.fetchImpl ?? fetch;

  return {
    async parsePage(input: VisionParserInput): Promise<PageAnalysisResult> {
      if (!apiKey) {
        throw new Error("GEMINI_API_KEY is not configured");
      }

      const endpoint = `${GEMINI_API_BASE_URL}/${encodeURIComponent(model)}:generateContent`;
      const body = {
        contents: [
          {
            role: "user",
            parts: [
              { text: buildVisionPrompt(input) },
              {
                inlineData: {
                  mimeType: input.mimeType,
                  data: uint8ArrayToBase64(input.imageBytes),
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
          responseSchema: GEMINI_RESPONSE_SCHEMA,
        },
      };

      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        throw new Error(`Gemini vision request failed with status ${response.status}`);
      }

      const payload = (await response.json()) as GeminiGenerateContentResponse;
      const rawText = extractResponseText(payload);

      if (!rawText) {
        throw new Error("Gemini vision response did not contain structured JSON output");
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawText);
      } catch {
        throw new Error("Gemini vision response returned invalid JSON");
      }

      const validated = pageAnalysisSchema.parse(clampRawAnalysisBoxes(parsedJson));
      return normalizePageAnalysisOrder(validated, input.readingDirection);
    },
  };
}
