import {
  chapterParseWorkflowParamsSchema,
  type ChapterParseWorkflowParams,
} from "@MangaVox/api/modules/analysis/analysis.schemas";
import {
  getChapterParseContext,
  markChapterParseCompleted,
  markChapterParseFailed,
  markChapterParsing,
  markPageParseFailed,
  markPageParsing,
  persistPageAnalysis,
} from "@MangaVox/api/modules/analysis/analysis.service";
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";

import type { CloudflareEnv } from "../../cloudflare-env";
import { getDb, getMediaBucket, getVisionParser } from "../adapters/cloudflare";
import { ensureLoggerInitialized, logServerError } from "../http/middleware/logging";
import { redactString } from "../http/middleware/redaction";

function toSafeErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return redactString(error.message || error.name);
  }
  return "Unknown vision parsing error";
}

export class ChapterWorkflow extends WorkflowEntrypoint<CloudflareEnv, ChapterParseWorkflowParams> {
  override async run(
    event: Readonly<WorkflowEvent<ChapterParseWorkflowParams>>,
    step: WorkflowStep,
  ) {
    ensureLoggerInitialized();

    const params = chapterParseWorkflowParamsSchema.parse(event.payload);
    const db = getDb(this.env);
    const mediaBucket = getMediaBucket(this.env);
    const visionParser = getVisionParser(this.env);

    try {
      const parseContext = await step.do("prepare-chapter-parse", async () => {
        await markChapterParsing(db, {
          chapterId: params.chapterId,
          userId: params.userId,
        });

        return getChapterParseContext(db, {
          chapterId: params.chapterId,
          userId: params.userId,
          pageIds: params.pageIds,
        });
      });

      const knownCharacters = [...parseContext.knownCharacters];

      for (const pageItem of parseContext.pages) {
        const currentKnownCharacters = [...knownCharacters];

        try {
          const pageResult = await step.do(
            `parse-page-${pageItem.pageNumber}-${pageItem.id}`,
            {
              retries: {
                limit: 2,
                delay: "5 seconds",
                backoff: "exponential",
              },
              timeout: "2 minutes",
            },
            async () => {
              await markPageParsing(db, {
                pageId: pageItem.id,
                userId: params.userId,
              });

              const object = await mediaBucket.get(pageItem.r2Key);
              if (!object) {
                throw new Error(`Page media object missing in R2 for page ${pageItem.pageNumber}`);
              }

              const imageBytes = new Uint8Array(await object.arrayBuffer());
              const analysis = await visionParser.parsePage({
                imageBytes,
                mimeType: "image/webp",
                readingDirection: parseContext.readingDirection,
                knownCharacters: currentKnownCharacters,
              });

              return persistPageAnalysis(db, {
                volumeId: parseContext.volumeId,
                pageId: pageItem.id,
                userId: params.userId,
                readingDirection: parseContext.readingDirection,
                analysis,
              });
            },
          );

          for (const characterName of pageResult.newCharacterNames) {
            if (!knownCharacters.includes(characterName)) {
              knownCharacters.push(characterName);
            }
          }
        } catch (error) {
          logServerError("chapter-workflow.parse-page", error);
          const safeMessage = toSafeErrorMessage(error);
          await step.do(`mark-page-failed-${pageItem.pageNumber}-${pageItem.id}`, async () => {
            await markPageParseFailed(db, {
              pageId: pageItem.id,
              userId: params.userId,
              errorMessage: safeMessage,
            });
          });
        }
      }

      return await step.do("finalize-chapter-parse", async () => {
        return markChapterParseCompleted(db, {
          chapterId: params.chapterId,
          userId: params.userId,
        });
      });
    } catch (error) {
      logServerError("chapter-workflow.run", error);
      const safeMessage = toSafeErrorMessage(error);
      await step.do("mark-chapter-failed", async () => {
        await markChapterParseFailed(db, {
          chapterId: params.chapterId,
          userId: params.userId,
          errorMessage: safeMessage,
        });
      });
      throw error;
    }
  }
}
