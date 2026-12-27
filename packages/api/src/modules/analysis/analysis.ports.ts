import type { ReadingDirection } from "@MangaVox/db/schema/manga";

import type { ChapterParseWorkflowParams, PageAnalysisResult } from "./analysis.schemas";

export type VisionParserInput = {
  imageBytes: Uint8Array;
  mimeType: "image/webp";
  readingDirection: ReadingDirection;
  knownCharacters: string[];
};

export interface VisionParserPort {
  parsePage(input: VisionParserInput): Promise<PageAnalysisResult>;
}

export interface ChapterWorkflowPort {
  enqueueChapterParse(params: ChapterParseWorkflowParams): Promise<{ instanceId: string }>;
}
