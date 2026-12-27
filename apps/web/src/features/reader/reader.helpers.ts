import type { NormalizedBox } from "@MangaVox/api/modules/analysis/analysis.schemas";
import type {
  ChapterPlaybackManifest,
  PlaybackBubble,
  PlaybackPage,
  PlaybackPanel,
} from "@MangaVox/api/modules/playback/playback.schemas";
import type { AudioTiming, WordTiming } from "@MangaVox/api/modules/tts/tts.schemas";

export type {
  AudioTiming,
  ChapterPlaybackManifest,
  NormalizedBox,
  PlaybackBubble,
  PlaybackPage,
  PlaybackPanel,
  WordTiming,
};

export type ReadingDirection = ChapterPlaybackManifest["volume"]["readingDirection"];

export const SPEED_MIN = 0.75;
export const SPEED_MAX = 1.5;
export const SPEED_STEP = 0.05;
export const SPEED_TICKS = [
  0.75, 0.8, 0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.15, 1.2, 1.25, 1.3, 1.35, 1.4, 1.45, 1.5,
] as const;

export const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5] as const;
export type PlaybackSpeed = number;

export const READER_POLL_INTERVAL_MS = 3_000;

/**
 * Clamps a numeric playback speed to `[0.75, 1.50]` and snaps to the nearest `0.05` increment.
 */
export function clampAndSnapSpeed(value: number): PlaybackSpeed {
  if (!Number.isFinite(value)) {
    return 1;
  }
  const clamped = Math.min(SPEED_MAX, Math.max(SPEED_MIN, value));
  return Math.round(clamped / SPEED_STEP) * SPEED_STEP === 0
    ? SPEED_MIN
    : Number((Math.round(clamped / SPEED_STEP) * SPEED_STEP).toFixed(2));
}

/**
 * Formats a playback speed with two decimal places for the live scrubber readout (e.g. `1.00x`).
 */
export function formatSpeedLabel(speed: number): string {
  return `${clampAndSnapSpeed(speed).toFixed(2)}x`;
}

/**
 * Formats a playback speed compactly for buttons and preset pills (e.g. `1x`, `1.25x`, `1.5x`).
 */
export function formatCompactSpeed(speed: number): string {
  return `${Number(clampAndSnapSpeed(speed).toFixed(2))}x`;
}

/**
 * Detects whether the user has requested reduced motion via media query.
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export interface FlattenedBubbleItem {
  index: number;
  pageIndex: number;
  pageNumber: number;
  panelIndex: number;
  bubbleIndex: number;
  bubble: PlaybackBubble;
}

export interface SvgRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface EmotionBadgeMeta {
  label: string;
  badgeClass: string;
}

/**
 * Flattens ordered chapter pages -> panels -> speech bubbles into an indexed
 * playback queue preserving the server's reading-order sequence.
 */
export function flattenChapterBubbles(manifest: ChapterPlaybackManifest): FlattenedBubbleItem[] {
  const queue: FlattenedBubbleItem[] = [];

  for (let pageIndex = 0; pageIndex < manifest.pages.length; pageIndex++) {
    const page = manifest.pages[pageIndex]!;
    for (let panelIndex = 0; panelIndex < page.panels.length; panelIndex++) {
      const panel = page.panels[panelIndex]!;
      for (let bubbleIndex = 0; bubbleIndex < panel.bubbles.length; bubbleIndex++) {
        const bubble = panel.bubbles[bubbleIndex]!;
        queue.push({
          index: queue.length,
          pageIndex,
          pageNumber: page.pageNumber,
          panelIndex,
          bubbleIndex,
          bubble,
        });
      }
    }
  }

  return queue;
}

function clampCoord(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Converts a normalized `[0..1000]` bounding box into SVG `viewBox="0 0 1000 1000"`
 * rect coordinates, clamped cleanly within bounds.
 */
export function normalizedBoxToSvgRect(box: NormalizedBox): SvgRect {
  const x = clampCoord(box.x, 0, 1000);
  const y = clampCoord(box.y, 0, 1000);
  const width = clampCoord(box.w, 0, 1000 - x);
  const height = clampCoord(box.h, 0, 1000 - y);

  return { x, y, width, height };
}

/**
 * Finds the currently spoken word index from ElevenLabs `wordTimings` at `currentTimeMs`.
 * Returns `-1` when no word is active at that timestamp.
 */
export function findActiveWordIndex(
  wordTimings: readonly WordTiming[],
  currentTimeMs: number,
): number {
  if (wordTimings.length === 0 || !Number.isFinite(currentTimeMs) || currentTimeMs < 0) {
    return -1;
  }

  // Prefer half-open [startMs, endMs) so touching boundaries resolve to the incoming word.
  for (let i = 0; i < wordTimings.length; i++) {
    const entry = wordTimings[i]!;
    if (currentTimeMs >= entry.startMs && currentTimeMs < entry.endMs) {
      return i;
    }
  }

  // Fall back to inclusive endMs (e.g. exact end of final word or zero-duration token).
  for (let i = wordTimings.length - 1; i >= 0; i--) {
    const entry = wordTimings[i]!;
    if (currentTimeMs >= entry.startMs && currentTimeMs <= entry.endMs) {
      return i;
    }
  }

  return -1;
}

/**
 * Maps `ArrowLeft` / `ArrowRight` to a relative bubble step (`-1` previous, `1` next)
 * respecting manga RTL (ArrowLeft = next, ArrowRight = prev) vs LTR (ArrowRight = next, ArrowLeft = prev).
 */
export function resolveDirectionStep(key: string, readingDirection: ReadingDirection): -1 | 1 | 0 {
  if (key === "ArrowLeft") {
    return readingDirection === "rtl" ? 1 : -1;
  }
  if (key === "ArrowRight") {
    return readingDirection === "rtl" ? -1 : 1;
  }
  return 0;
}

function formatEmotionLabel(emotion: string): string {
  const trimmed = emotion.trim();
  if (trimmed.length === 0) {
    return "Neutral";
  }
  return trimmed
    .split(/[\s_-]+/)
    .filter((part) => part.length > 0)
    .map((part) => `${part[0]!.toUpperCase()}${part.slice(1).toLowerCase()}`)
    .join(" ");
}

/**
 * Returns display label and Tailwind 4 design token classes for a speech bubble's
 * emotion or narration badge.
 */
export function getEmotionBadgeMeta(
  emotion: string | null | undefined,
  isNarration: boolean,
): EmotionBadgeMeta {
  const normalized = (emotion ?? "").trim().toLowerCase();

  if (isNarration && normalized.length === 0) {
    return {
      label: "Narration",
      badgeClass: "border-paper-400/35 bg-surface-elevated text-paper-200",
    };
  }

  if (
    normalized.includes("angry") ||
    normalized.includes("shout") ||
    normalized.includes("furious") ||
    normalized.includes("rage") ||
    normalized.includes("yell")
  ) {
    return {
      label: formatEmotionLabel(normalized),
      badgeClass: "border-danger/45 bg-danger/15 text-danger",
    };
  }

  if (
    normalized.includes("excited") ||
    normalized.includes("happy") ||
    normalized.includes("joy") ||
    normalized.includes("laugh") ||
    normalized.includes("determined")
  ) {
    return {
      label: formatEmotionLabel(normalized),
      badgeClass: "border-bubble/45 bg-bubble/15 text-bubble",
    };
  }

  if (
    normalized.includes("sad") ||
    normalized.includes("cry") ||
    normalized.includes("whisper") ||
    normalized.includes("scared") ||
    normalized.includes("nervous") ||
    normalized.includes("fear") ||
    normalized.includes("somber")
  ) {
    return {
      label: formatEmotionLabel(normalized),
      badgeClass: "border-accent/40 bg-accent-muted/70 text-paper-200",
    };
  }

  if (
    normalized.includes("calm") ||
    normalized.includes("relief") ||
    normalized.includes("gentle") ||
    normalized.includes("warm")
  ) {
    return {
      label: formatEmotionLabel(normalized),
      badgeClass: "border-success/35 bg-success/15 text-success",
    };
  }

  if (isNarration) {
    return {
      label: `Narration · ${formatEmotionLabel(normalized)}`,
      badgeClass: "border-paper-400/35 bg-surface-elevated text-paper-200",
    };
  }

  return {
    label: normalized.length > 0 ? formatEmotionLabel(normalized) : "Neutral",
    badgeClass: "border-border-strong bg-surface-elevated text-foreground-muted",
  };
}

/**
 * Returns true if the manifest has any active background parsing or TTS work
 * that warrants live polling.
 */
export function hasPendingReaderWork(manifest: ChapterPlaybackManifest | undefined): boolean {
  if (!manifest) {
    return false;
  }

  if (
    manifest.chapter.status === "queued" ||
    manifest.chapter.status === "parsing" ||
    manifest.chapter.audioStatus === "queued" ||
    manifest.chapter.audioStatus === "generating"
  ) {
    return true;
  }

  for (const page of manifest.pages) {
    if (page.status === "parsing" || page.status === "uploaded") {
      return true;
    }
    for (const panel of page.panels) {
      for (const bubble of panel.bubbles) {
        if (bubble.audio.status === "pending") {
          return true;
        }
      }
    }
  }

  return false;
}

export function getReaderRefetchInterval(
  manifest: ChapterPlaybackManifest | undefined,
): number | false {
  return hasPendingReaderWork(manifest) ? READER_POLL_INTERVAL_MS : false;
}
