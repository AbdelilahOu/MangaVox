import type { ServerEnv } from "@MangaVox/infra/alchemy.run";

// This file infers types for the cloudflare:workers environment from your Alchemy Worker.
// Inferred bindings include DB (D1Database), MEDIA_BUCKET (R2Bucket),
// CHAPTER_WORKFLOW (Workflow<ChapterParseWorkflowParams>),
// AUDIO_WORKFLOW (Workflow<AudioWorkflowParams>),
// and optional GEMINI_API_KEY / ELEVENLABS_API_KEY.
// @see https://alchemy.run/cloudflare/compute/workers

export type CloudflareEnv = ServerEnv;

declare global {
  type Env = CloudflareEnv;
}

declare module "cloudflare:workers" {
  namespace Cloudflare {
    export interface Env extends CloudflareEnv {}
  }
}
