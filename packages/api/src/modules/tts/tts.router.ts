import type { Database } from "@MangaVox/db";

import { protectedProcedure } from "../../index";
import { getChapterAudioInput, retryBubbleAudioInput, startChapterAudioInput } from "./tts.schemas";
import {
  getChapterAudio,
  retryBubbleAudio,
  startChapterAudio,
  type TtsRepository,
} from "./tts.service";

export type TtsRouterOptions = {
  getRepo?: (db: Database) => TtsRepository;
};

export function createTtsRouter(options: TtsRouterOptions = {}) {
  return {
    startChapterAudio: protectedProcedure
      .input(startChapterAudioInput)
      .handler(({ context, input }) =>
        startChapterAudio(
          {
            db: context.db,
            userId: context.session.user.id,
            audioWorkflow: context.audioWorkflow,
            mediaStorage: context.mediaStorage,
            repo: options.getRepo?.(context.db),
          },
          input,
        ),
      ),

    getChapterAudio: protectedProcedure.input(getChapterAudioInput).handler(({ context, input }) =>
      getChapterAudio(
        {
          db: context.db,
          userId: context.session.user.id,
          repo: options.getRepo?.(context.db),
        },
        input,
      ),
    ),

    retryBubbleAudio: protectedProcedure
      .input(retryBubbleAudioInput)
      .handler(({ context, input }) =>
        retryBubbleAudio(
          {
            db: context.db,
            userId: context.session.user.id,
            audioWorkflow: context.audioWorkflow,
            mediaStorage: context.mediaStorage,
            repo: options.getRepo?.(context.db),
          },
          input,
        ),
      ),
  };
}

export const ttsRouter = createTtsRouter();
