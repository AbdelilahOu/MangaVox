import type { Context as ApiContext } from "@MangaVox/api/context";
import type {
  ChapterWorkflowPort,
  VisionParserPort,
} from "@MangaVox/api/modules/analysis/analysis.ports";
import type { AudioWorkflowPort, TtsPort } from "@MangaVox/api/modules/tts/tts.ports";
import type { VoiceCatalogPort } from "@MangaVox/api/modules/voices/voices.ports";
import type { MediaStoragePort } from "@MangaVox/api/modules/volumes/volumes.ports";
import { createAuth as createConfiguredAuth } from "@MangaVox/auth";
import { type Database, createDb } from "@MangaVox/db";

import type { CloudflareEnv } from "../../cloudflare-env";
import { createAudioWorkflowAdapter } from "./audio-workflow";
import { createChapterWorkflowAdapter } from "./chapter-workflow";
import { ENV } from "./env";
import { createR2MediaStorage } from "./r2-media";
import { createElevenLabsTtsAdapter } from "./tts-elevenlabs";
import { createGeminiVisionParser } from "./vision-gemini";
import { createVoiceCatalogAdapter } from "./voice-catalog";

export function getEnv(override?: CloudflareEnv): CloudflareEnv {
  return override ?? ENV;
}

export function getDb(env: CloudflareEnv = ENV): Database {
  return createDb(env);
}

export function getMediaBucket(env: CloudflareEnv = ENV) {
  return env.MEDIA_BUCKET;
}

export function getMediaStorage(env: CloudflareEnv = ENV): MediaStoragePort {
  return createR2MediaStorage(getMediaBucket(env));
}

export function getChapterWorkflow(env: CloudflareEnv = ENV): ChapterWorkflowPort | undefined {
  if (!env.CHAPTER_WORKFLOW) {
    return undefined;
  }
  return createChapterWorkflowAdapter(env.CHAPTER_WORKFLOW);
}

export function getAudioWorkflow(env: CloudflareEnv = ENV): AudioWorkflowPort | undefined {
  if (!env.AUDIO_WORKFLOW) {
    return undefined;
  }
  return createAudioWorkflowAdapter(env.AUDIO_WORKFLOW);
}

export function getVisionParser(env: CloudflareEnv = ENV): VisionParserPort {
  return createGeminiVisionParser({
    apiKey: env.GEMINI_API_KEY ?? "",
  });
}

export function getVoiceCatalog(env: CloudflareEnv = ENV): VoiceCatalogPort {
  return createVoiceCatalogAdapter({
    apiKey: env.ELEVENLABS_API_KEY,
  });
}

export function getTtsProvider(env: CloudflareEnv = ENV): TtsPort {
  return createElevenLabsTtsAdapter({
    apiKey: env.ELEVENLABS_API_KEY ?? "",
  });
}

export function createAuth(database?: Database, env: CloudflareEnv = ENV) {
  return createConfiguredAuth(env, database ?? getDb(env));
}

export async function createRequestContext(
  request: Request,
  env: CloudflareEnv = ENV,
): Promise<ApiContext> {
  const db = getDb(env);
  const auth = createAuth(db, env);
  const session = await auth.api.getSession({
    headers: request.headers,
  });

  return {
    db,
    session,
    mediaStorage: getMediaStorage(env),
    chapterWorkflow: getChapterWorkflow(env),
    audioWorkflow: getAudioWorkflow(env),
    voiceCatalog: getVoiceCatalog(env),
  };
}
