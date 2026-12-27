import type { Database } from "@MangaVox/db";

import { protectedProcedure } from "../../index";
import type { MediaStoragePort } from "./volumes.ports";
import {
  completeUploadInputSchema,
  createChapterInputSchema,
  createVolumeInputSchema,
  deleteChapterInputSchema,
  deleteVolumeInputSchema,
  getChapterInputSchema,
  getVolumeInputSchema,
  markPageUploadedInputSchema,
  registerPagesInputSchema,
} from "./volumes.schemas";
import {
  completeChapterUpload,
  createChapter,
  createVolume,
  deleteChapter,
  deleteVolume,
  getChapter,
  getVolume,
  listVolumes,
  markPageUploaded,
  registerPages,
  type VolumesRepository,
} from "./volumes.service";

export type VolumesRouterOptions = {
  createRepo?: (db: Database) => VolumesRepository;
  mediaStorage?: MediaStoragePort;
};

export function createVolumesRouter(options: VolumesRouterOptions = {}) {
  const buildServiceContext = (context: {
    db: Database;
    session: { user: { id: string } };
    mediaStorage?: MediaStoragePort;
  }) => ({
    db: context.db,
    userId: context.session.user.id,
    mediaStorage: context.mediaStorage ?? options.mediaStorage,
    repo: options.createRepo ? options.createRepo(context.db) : undefined,
  });

  return {
    createVolume: protectedProcedure
      .input(createVolumeInputSchema)
      .handler(({ context, input }) => createVolume(buildServiceContext(context), input)),

    listVolumes: protectedProcedure.handler(({ context }) =>
      listVolumes(buildServiceContext(context)),
    ),

    getVolume: protectedProcedure
      .input(getVolumeInputSchema)
      .handler(({ context, input }) => getVolume(buildServiceContext(context), input)),

    deleteVolume: protectedProcedure
      .input(deleteVolumeInputSchema)
      .handler(({ context, input }) => deleteVolume(buildServiceContext(context), input)),

    createChapter: protectedProcedure
      .input(createChapterInputSchema)
      .handler(({ context, input }) => createChapter(buildServiceContext(context), input)),

    getChapter: protectedProcedure
      .input(getChapterInputSchema)
      .handler(({ context, input }) => getChapter(buildServiceContext(context), input)),

    deleteChapter: protectedProcedure
      .input(deleteChapterInputSchema)
      .handler(({ context, input }) => deleteChapter(buildServiceContext(context), input)),

    registerPages: protectedProcedure
      .input(registerPagesInputSchema)
      .handler(({ context, input }) => registerPages(buildServiceContext(context), input)),

    markPageUploaded: protectedProcedure
      .input(markPageUploadedInputSchema)
      .handler(({ context, input }) => markPageUploaded(buildServiceContext(context), input)),

    completeUpload: protectedProcedure
      .input(completeUploadInputSchema)
      .handler(({ context, input }) => completeChapterUpload(buildServiceContext(context), input)),
  };
}

export const volumesRouter = createVolumesRouter();
