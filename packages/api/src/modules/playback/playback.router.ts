import type { Database } from "@MangaVox/db";

import { protectedProcedure } from "../../index";
import {
  getChapterPlaybackManifestInputSchema,
  updateVolumeReadingDirectionInputSchema,
} from "./playback.schemas";
import {
  getChapterPlaybackManifest,
  updateVolumeReadingDirection,
  type PlaybackRepository,
} from "./playback.service";

export type PlaybackRouterOptions = {
  getRepo?: (db: Database) => PlaybackRepository;
};

export function createPlaybackRouter(options: PlaybackRouterOptions = {}) {
  return {
    getChapterPlaybackManifest: protectedProcedure
      .input(getChapterPlaybackManifestInputSchema)
      .handler(({ context, input }) =>
        getChapterPlaybackManifest(
          {
            db: context.db,
            userId: context.session.user.id,
            repo: options.getRepo?.(context.db),
          },
          input,
        ),
      ),

    updateVolumeReadingDirection: protectedProcedure
      .input(updateVolumeReadingDirectionInputSchema)
      .handler(({ context, input }) =>
        updateVolumeReadingDirection(
          {
            db: context.db,
            userId: context.session.user.id,
            repo: options.getRepo?.(context.db),
          },
          input,
        ),
      ),
  };
}

export const playbackRouter = createPlaybackRouter();
