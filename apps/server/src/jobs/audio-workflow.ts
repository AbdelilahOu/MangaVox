import {
  audioWorkflowParamsSchema,
  type AudioWorkflowParams,
} from "@MangaVox/api/modules/tts/tts.schemas";
import {
  getChapterAudioContext,
  markBubbleAudioFailed,
  markChapterAudioCompleted,
  markChapterAudioFailed,
  markChapterAudioGenerating,
  synthesizeBubbleWithCache,
} from "@MangaVox/api/modules/tts/tts.service";
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";

import type { CloudflareEnv } from "../../cloudflare-env";
import { getDb, getMediaStorage, getTtsProvider } from "../adapters/cloudflare";
import { ensureLoggerInitialized, logServerError } from "../http/middleware/logging";
import { redactString } from "../http/middleware/redaction";

function toSafeErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return redactString(error.message || error.name);
  }
  return "Unknown audio synthesis error";
}

export class AudioWorkflow extends WorkflowEntrypoint<CloudflareEnv, AudioWorkflowParams> {
  override async run(event: Readonly<WorkflowEvent<AudioWorkflowParams>>, step: WorkflowStep) {
    ensureLoggerInitialized();

    const params = audioWorkflowParamsSchema.parse(event.payload);
    const db = getDb(this.env);
    const mediaStorage = getMediaStorage(this.env);
    const ttsPort = getTtsProvider(this.env);

    try {
      const audioContext = await step.do("prepare-chapter-audio", async () => {
        await markChapterAudioGenerating(db, {
          chapterId: params.chapterId,
          userId: params.userId,
        });

        return getChapterAudioContext(db, {
          chapterId: params.chapterId,
          userId: params.userId,
          bubbleIds: params.bubbleIds,
        });
      });

      for (const bubbleItem of audioContext.bubbles) {
        try {
          await step.do(
            `synthesize-bubble-${bubbleItem.speechBubbleId}`,
            {
              retries: {
                limit: 2,
                delay: "5 seconds",
                backoff: "exponential",
              },
              timeout: "2 minutes",
            },
            async () =>
              synthesizeBubbleWithCache({
                db,
                userId: params.userId,
                chapterId: params.chapterId,
                pageId: bubbleItem.pageId,
                speechBubbleId: bubbleItem.speechBubbleId,
                text: bubbleItem.text,
                voiceId: bubbleItem.voiceId,
                emotion: bubbleItem.emotion,
                modelId: bubbleItem.modelId,
                ttsPort,
                mediaStorage,
              }),
          );
        } catch (error) {
          logServerError("audio-workflow.synthesize-bubble", error);
          const safeMessage = toSafeErrorMessage(error);
          await step.do(`mark-bubble-failed-${bubbleItem.speechBubbleId}`, async () => {
            await markBubbleAudioFailed(db, {
              speechBubbleId: bubbleItem.speechBubbleId,
              chapterId: params.chapterId,
              pageId: bubbleItem.pageId,
              userId: params.userId,
              errorMessage: safeMessage,
            });
          });
        }
      }

      return await step.do("finalize-chapter-audio", async () => {
        return markChapterAudioCompleted(db, {
          chapterId: params.chapterId,
          userId: params.userId,
        });
      });
    } catch (error) {
      logServerError("audio-workflow.run", error);
      const safeMessage = toSafeErrorMessage(error);
      await step.do("mark-chapter-audio-failed", async () => {
        await markChapterAudioFailed(db, {
          chapterId: params.chapterId,
          userId: params.userId,
          errorMessage: safeMessage,
        });
      });
      throw error;
    }
  }
}
