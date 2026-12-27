import type { RouterClient } from "@orpc/server";

import { protectedProcedure, publicProcedure } from "../index";
import { analysisRouter } from "../modules/analysis/analysis.router";
import { playbackRouter } from "../modules/playback/playback.router";
import { quotasRouter } from "../modules/quotas/quotas.router";
import { ttsRouter } from "../modules/tts/tts.router";
import { voicesRouter } from "../modules/voices/voices.router";
import { volumesRouter } from "../modules/volumes/volumes.router";

export const appRouter = {
  healthCheck: publicProcedure.handler(() => {
    return "OK";
  }),
  privateData: protectedProcedure.handler(({ context }) => {
    return {
      message: "This is private",
      user: context.session?.user,
    };
  }),
  volumes: volumesRouter,
  analysis: analysisRouter,
  playback: playbackRouter,
  quotas: quotasRouter,
  voices: voicesRouter,
  tts: ttsRouter,
};
export type AppRouter = typeof appRouter;
export type AppRouterClient = RouterClient<typeof appRouter>;
