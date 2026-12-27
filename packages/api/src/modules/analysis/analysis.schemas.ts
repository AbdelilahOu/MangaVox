import type { ReadingDirection } from "@MangaVox/db/schema/manga";
import { z } from "zod";

export const NORMALIZED_COORD_MIN = 0;
export const NORMALIZED_COORD_MAX = 1000;

export const normalizedBoxSchema = z
  .object({
    x: z.number().finite().min(NORMALIZED_COORD_MIN).max(NORMALIZED_COORD_MAX),
    y: z.number().finite().min(NORMALIZED_COORD_MIN).max(NORMALIZED_COORD_MAX),
    w: z.number().finite().min(NORMALIZED_COORD_MIN).max(NORMALIZED_COORD_MAX),
    h: z.number().finite().min(NORMALIZED_COORD_MIN).max(NORMALIZED_COORD_MAX),
  })
  .strict()
  .refine((box) => box.x + box.w <= NORMALIZED_COORD_MAX, {
    message: "Box x + w must not exceed 1000",
    path: ["w"],
  })
  .refine((box) => box.y + box.h <= NORMALIZED_COORD_MAX, {
    message: "Box y + h must not exceed 1000",
    path: ["h"],
  });

export type NormalizedBox = z.infer<typeof normalizedBoxSchema>;

export const bubbleAnalysisSchema = z
  .object({
    box: normalizedBoxSchema,
    text: z.string().trim().min(1).max(4000),
    speakerName: z.string().trim().min(1).max(120).nullable(),
    emotion: z.string().trim().min(1).max(60).nullable(),
    isNarration: z.boolean().default(false),
  })
  .strict();

export type BubbleAnalysis = z.infer<typeof bubbleAnalysisSchema>;

export const panelAnalysisSchema = z
  .object({
    box: normalizedBoxSchema,
    bubbles: z.array(bubbleAnalysisSchema).max(64),
  })
  .strict();

export type PanelAnalysis = z.infer<typeof panelAnalysisSchema>;

export const pageAnalysisSchema = z
  .object({
    panels: z.array(panelAnalysisSchema).max(32),
  })
  .strict();

export type PageAnalysisResult = z.infer<typeof pageAnalysisSchema>;

export const chapterParseWorkflowParamsSchema = z
  .object({
    chapterId: z.string().trim().min(1),
    userId: z.string().trim().min(1),
    pageIds: z.array(z.string().trim().min(1)).min(1).optional(),
  })
  .strict();

export type ChapterParseWorkflowParams = z.infer<typeof chapterParseWorkflowParamsSchema>;

export const startChapterParseInput = z
  .object({
    chapterId: z.string().trim().min(1),
  })
  .strict();

export type StartChapterParseInput = z.infer<typeof startChapterParseInput>;

export const retryChapterParseInput = z
  .object({
    chapterId: z.string().trim().min(1),
  })
  .strict();

export type RetryChapterParseInput = z.infer<typeof retryChapterParseInput>;

export const retryPageParseInput = z
  .object({
    pageId: z.string().trim().min(1),
  })
  .strict();

export type RetryPageParseInput = z.infer<typeof retryPageParseInput>;

export const getChapterAnalysisInput = z
  .object({
    chapterId: z.string().trim().min(1),
  })
  .strict();

export type GetChapterAnalysisInput = z.infer<typeof getChapterAnalysisInput>;

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    throw new RangeError("Coordinate must be a finite number");
  }
  const rounded = Math.round(value);
  if (rounded < min) return min;
  if (rounded > max) return max;
  return rounded;
}

/**
 * Clamps and rounds a bounding box into integer `[0..1000]` coordinates while
 * guaranteeing `x + w <= 1000` and `y + h <= 1000`.
 */
export function clampNormalizedBox(box: {
  x: number;
  y: number;
  w: number;
  h: number;
}): NormalizedBox {
  const x = clampInt(box.x, NORMALIZED_COORD_MIN, NORMALIZED_COORD_MAX);
  const y = clampInt(box.y, NORMALIZED_COORD_MIN, NORMALIZED_COORD_MAX);
  const w = clampInt(box.w, NORMALIZED_COORD_MIN, NORMALIZED_COORD_MAX - x);
  const h = clampInt(box.h, NORMALIZED_COORD_MIN, NORMALIZED_COORD_MAX - y);

  return { x, y, w, h };
}

type BoxedItem = { box: NormalizedBox };

const ROW_OVERLAP_THRESHOLD = 0.35;

/**
 * Orders boxes in manga reading order: top-to-bottom rows, then right-to-left
 * (`rtl`) or left-to-right (`ltr`) within each horizontal band.
 */
export function sortBoxesInReadingOrder<T extends BoxedItem>(
  items: readonly T[],
  readingDirection: ReadingDirection,
): T[] {
  if (items.length <= 1) {
    return [...items];
  }

  const byTop = [...items].sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);

  type Row = {
    top: number;
    bottom: number;
    items: T[];
  };

  const rows: Row[] = [];

  for (const item of byTop) {
    const itemTop = item.box.y;
    const itemBottom = item.box.y + item.box.h;
    const itemHeight = Math.max(item.box.h, 1);

    const lastRow = rows[rows.length - 1];
    if (lastRow) {
      const rowHeight = Math.max(lastRow.bottom - lastRow.top, 1);
      const overlap = Math.min(lastRow.bottom, itemBottom) - Math.max(lastRow.top, itemTop);
      const overlapRatio = overlap / Math.min(rowHeight, itemHeight);

      if (overlapRatio >= ROW_OVERLAP_THRESHOLD) {
        lastRow.items.push(item);
        lastRow.top = Math.min(lastRow.top, itemTop);
        lastRow.bottom = Math.max(lastRow.bottom, itemBottom);
        continue;
      }
    }

    rows.push({
      top: itemTop,
      bottom: itemBottom,
      items: [item],
    });
  }

  const ordered: T[] = [];
  for (const row of rows) {
    row.items.sort((a, b) => {
      if (readingDirection === "rtl") {
        const rightDiff = b.box.x + b.box.w - (a.box.x + a.box.w);
        if (rightDiff !== 0) return rightDiff;
        const centerDiff = b.box.x + b.box.w / 2 - (a.box.x + a.box.w / 2);
        if (centerDiff !== 0) return centerDiff;
      } else {
        const leftDiff = a.box.x - b.box.x;
        if (leftDiff !== 0) return leftDiff;
        const centerDiff = a.box.x + a.box.w / 2 - (b.box.x + b.box.w / 2);
        if (centerDiff !== 0) return centerDiff;
      }
      return a.box.y - b.box.y;
    });
    ordered.push(...row.items);
  }

  return ordered;
}

/**
 * Clamps all boxes to integer `[0..1000]` coordinates and sorts panels and
 * their speech bubbles according to the volume's reading direction (`rtl` or `ltr`).
 */
export function normalizePageAnalysisOrder(
  analysis: PageAnalysisResult,
  readingDirection: ReadingDirection,
): PageAnalysisResult {
  const clampedPanels = analysis.panels.map((panel) => {
    const clampedBubbles = panel.bubbles.map((bubble) => ({
      ...bubble,
      box: clampNormalizedBox(bubble.box),
    }));

    return {
      box: clampNormalizedBox(panel.box),
      bubbles: sortBoxesInReadingOrder(clampedBubbles, readingDirection),
    };
  });

  return {
    panels: sortBoxesInReadingOrder(clampedPanels, readingDirection),
  };
}
