import type { Session } from "@MangaVox/auth";
import type { Database } from "@MangaVox/db";

import type { ChapterWorkflowPort } from "./modules/analysis/analysis.ports";
import type { AudioWorkflowPort } from "./modules/tts/tts.ports";
import type { VoiceCatalogPort } from "./modules/voices/voices.ports";
import type { MediaStoragePort } from "./modules/volumes/volumes.ports";

export type Context = {
  session: Session | null;
  db: Database;
  mediaStorage?: MediaStoragePort;
  chapterWorkflow?: ChapterWorkflowPort;
  audioWorkflow?: AudioWorkflowPort;
  voiceCatalog?: VoiceCatalogPort;
};
