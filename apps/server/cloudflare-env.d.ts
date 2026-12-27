import type { ServerEnv } from "@MangaVox/infra/alchemy.run";

// This file infers types for the cloudflare:workers environment from your Alchemy Worker.
// Inferred bindings include DB (D1Database) and MEDIA_BUCKET (R2Bucket).
// CHAPTER_WORKFLOW (Workflow<...>) will be inferred automatically once ChapterWorkflow is
// exported from apps/server/src/index.ts and bound in packages/infra/alchemy.run.ts.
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
