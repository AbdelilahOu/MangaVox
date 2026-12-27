import type {
  ChapterRecord,
  VolumeWithChapters,
} from "@MangaVox/api/modules/volumes/volumes.service";

export type LibraryVolume = VolumeWithChapters;
export type LibraryChapter = ChapterRecord;
export type LibraryChapterStatus = LibraryChapter["status"];
export type LibraryReadingDirection = LibraryVolume["readingDirection"];

export const LIBRARY_POLL_INTERVAL_MS = 3000;

export const ACTIVE_CHAPTER_STATUSES: ReadonlySet<LibraryChapterStatus> = new Set([
  "uploading",
  "queued",
  "parsing",
]);

export function isActiveChapterStatus(status: LibraryChapterStatus): boolean {
  return ACTIVE_CHAPTER_STATUSES.has(status);
}

export function hasActiveProcessingChapters(
  volumes: readonly Pick<LibraryVolume, "chapters">[] | undefined,
): boolean {
  if (!volumes || volumes.length === 0) {
    return false;
  }

  return volumes.some((volume) =>
    volume.chapters.some((chapter) => isActiveChapterStatus(chapter.status)),
  );
}

export function getLibraryRefetchInterval(
  volumes: readonly Pick<LibraryVolume, "chapters">[] | undefined,
): number | false {
  return hasActiveProcessingChapters(volumes) ? LIBRARY_POLL_INTERVAL_MS : false;
}

export interface ChapterStatusMeta {
  label: string;
  tone: "active" | "success" | "danger";
  badgeClass: string;
  dotClass: string;
  pulse: boolean;
}

const CHAPTER_STATUS_META: Record<LibraryChapterStatus, ChapterStatusMeta> = {
  uploading: {
    label: "Uploading",
    tone: "active",
    badgeClass: "border-bubble/35 bg-bubble/15 text-bubble",
    dotClass: "bg-bubble",
    pulse: true,
  },
  queued: {
    label: "Queued",
    tone: "active",
    badgeClass: "border-bubble/35 bg-bubble/15 text-bubble",
    dotClass: "bg-bubble",
    pulse: true,
  },
  parsing: {
    label: "Parsing",
    tone: "active",
    badgeClass: "border-accent/40 bg-accent-muted text-accent-foreground",
    dotClass: "bg-accent",
    pulse: true,
  },
  parsed: {
    label: "Parsed",
    tone: "success",
    badgeClass: "border-success/35 bg-success/15 text-success",
    dotClass: "bg-success",
    pulse: false,
  },
  failed: {
    label: "Failed",
    tone: "danger",
    badgeClass: "border-danger/40 bg-danger/15 text-danger",
    dotClass: "bg-danger",
    pulse: false,
  },
};

export function getChapterStatusMeta(status: LibraryChapterStatus): ChapterStatusMeta {
  return CHAPTER_STATUS_META[status];
}

export interface ReadingDirectionMeta {
  shortLabel: "RTL" | "LTR";
  fullLabel: string;
}

export function getReadingDirectionMeta(direction: LibraryReadingDirection): ReadingDirectionMeta {
  if (direction === "ltr") {
    return {
      shortLabel: "LTR",
      fullLabel: "Left to right",
    };
  }

  return {
    shortLabel: "RTL",
    fullLabel: "Right to left",
  };
}

export function buildCoverMediaUrl(coverPageId: string | null | undefined): string | null {
  if (!coverPageId) {
    return null;
  }
  return `/api/media/pages/${encodeURIComponent(coverPageId)}`;
}

export function formatPageCount(pageCount: number): string {
  return pageCount === 1 ? "1 page" : `${pageCount} pages`;
}

export function formatChapterCount(chapterCount: number): string {
  return chapterCount === 1 ? "1 chapter" : `${chapterCount} chapters`;
}
