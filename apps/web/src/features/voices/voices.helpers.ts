import type { UserQuotaSummary } from "@MangaVox/api/modules/quotas/quotas.schemas";
import type {
  VoiceProfile,
  VolumeCharacterRosterItem,
} from "@MangaVox/api/modules/voices/voices.schemas";
import type {
  ChapterRecord,
  VolumeWithChapters,
} from "@MangaVox/api/modules/volumes/volumes.service";

export type VolumeDetail = VolumeWithChapters;
export type VolumeChapter = ChapterRecord;
export type ChapterAudioStatus = VolumeChapter["audioStatus"];
export type { UserQuotaSummary, VoiceProfile, VolumeCharacterRosterItem };

export const VOICES_POLL_INTERVAL_MS = 3000;

export const ACTIVE_AUDIO_STATUSES: ReadonlySet<ChapterAudioStatus> = new Set([
  "queued",
  "generating",
]);

export function isActiveAudioStatus(status: ChapterAudioStatus): boolean {
  return ACTIVE_AUDIO_STATUSES.has(status);
}

export function hasActiveAudioChapters(
  chapters: readonly Pick<VolumeChapter, "audioStatus">[] | undefined,
): boolean {
  if (!chapters || chapters.length === 0) {
    return false;
  }

  return chapters.some((chapter) => isActiveAudioStatus(chapter.audioStatus));
}

export function getVoicesRefetchInterval(
  volume: Pick<VolumeDetail, "chapters"> | undefined,
): number | false {
  return hasActiveAudioChapters(volume?.chapters) ? VOICES_POLL_INTERVAL_MS : false;
}

export interface ChapterAudioStatusMeta {
  label: string;
  tone: "neutral" | "active" | "success" | "danger";
  badgeClass: string;
  dotClass: string;
  pulse: boolean;
}

const CHAPTER_AUDIO_STATUS_META: Record<ChapterAudioStatus, ChapterAudioStatusMeta> = {
  idle: {
    label: "No audio",
    tone: "neutral",
    badgeClass: "border-border bg-surface text-foreground-muted",
    dotClass: "bg-foreground-subtle",
    pulse: false,
  },
  queued: {
    label: "Audio queued",
    tone: "active",
    badgeClass: "border-bubble/35 bg-bubble/15 text-bubble",
    dotClass: "bg-bubble",
    pulse: true,
  },
  generating: {
    label: "Generating",
    tone: "active",
    badgeClass: "border-accent/40 bg-accent-muted text-accent-foreground",
    dotClass: "bg-accent",
    pulse: true,
  },
  ready: {
    label: "Audio ready",
    tone: "success",
    badgeClass: "border-success/35 bg-success/15 text-success",
    dotClass: "bg-success",
    pulse: false,
  },
  failed: {
    label: "Audio failed",
    tone: "danger",
    badgeClass: "border-danger/40 bg-danger/15 text-danger",
    dotClass: "bg-danger",
    pulse: false,
  },
};

export function getChapterAudioStatusMeta(status: ChapterAudioStatus): ChapterAudioStatusMeta {
  return CHAPTER_AUDIO_STATUS_META[status];
}

export function calculateQuotaPercent(used: number, limit: number): number {
  if (!Number.isFinite(used) || !Number.isFinite(limit) || limit <= 0) {
    return 0;
  }
  const raw = Math.round((used / limit) * 100);
  return Math.min(100, Math.max(0, raw));
}

export function formatNumber(value: number): string {
  return value.toLocaleString("en-US");
}

export function formatDialogueCount(count: number): string {
  return count === 1 ? "1 line" : `${formatNumber(count)} lines`;
}

export function formatVoiceTone(tone: string): string {
  const cleaned = tone.replaceAll("-", " ").trim();
  if (!cleaned) {
    return "";
  }
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function canStartChapterAudio(
  chapter: Pick<VolumeChapter, "status" | "audioStatus">,
): boolean {
  return chapter.status === "parsed" && !isActiveAudioStatus(chapter.audioStatus);
}
