import type { Database } from "@MangaVox/db";

import { protectedProcedure } from "../../index";
import type { VoiceCatalogPort } from "./voices.ports";
import {
  assignCharacterVoiceInputSchema,
  autoCastVolumeInputSchema,
  listVolumeCharactersInputSchema,
} from "./voices.schemas";
import {
  assignCharacterVoice,
  autoCastVolumeCharacters,
  listVoices,
  listVolumeCharacters,
  type VoicesRepository,
} from "./voices.service";

export type VoicesRouterOptions = {
  getRepo?: (db: Database) => VoicesRepository;
  voiceCatalog?: VoiceCatalogPort;
};

export function createVoicesRouter(options: VoicesRouterOptions = {}) {
  const buildServiceContext = (context: {
    db: Database;
    session: { user: { id: string } };
    voiceCatalog?: VoiceCatalogPort;
  }) => ({
    db: context.db,
    userId: context.session.user.id,
    voiceCatalog: context.voiceCatalog ?? options.voiceCatalog,
    repo: options.getRepo?.(context.db),
  });

  return {
    listVoices: protectedProcedure.handler(({ context }) =>
      listVoices(buildServiceContext(context)),
    ),

    listVolumeCharacters: protectedProcedure
      .input(listVolumeCharactersInputSchema)
      .handler(({ context, input }) => listVolumeCharacters(buildServiceContext(context), input)),

    assignCharacterVoice: protectedProcedure
      .input(assignCharacterVoiceInputSchema)
      .handler(({ context, input }) => assignCharacterVoice(buildServiceContext(context), input)),

    autoCastVolumeCharacters: protectedProcedure
      .input(autoCastVolumeInputSchema)
      .handler(({ context, input }) =>
        autoCastVolumeCharacters(buildServiceContext(context), input),
      ),
  };
}

export const voicesRouter = createVoicesRouter();
