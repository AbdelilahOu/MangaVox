import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import "varlock/auto-load";

export type ChapterParseWorkflowParams = {
  chapterId: string;
  userId: string;
  pageIds?: string[];
};

export type AudioWorkflowParams = {
  chapterId: string;
  userId: string;
  bubbleIds?: string[];
};

export const db = Cloudflare.D1.Database("database", {
  migrations: "../../packages/db/src/migrations",
});

export const mediaBucket = Cloudflare.R2.Bucket("media", {
  publicAccess: false,
});

export const chapterWorkflow = Cloudflare.Workflow<ChapterParseWorkflowParams>("ChapterWorkflow", {
  className: "ChapterWorkflow",
});

export const audioWorkflow = Cloudflare.Workflow<AudioWorkflowParams>("AudioWorkflow", {
  className: "AudioWorkflow",
});

export const server = Cloudflare.Worker("server", {
  main: "../../apps/server/src/index.ts",
  workersDev: false,
  compatibility: {
    flags: ["nodejs_compat"],
  },
  env: {
    DB: db,
    MEDIA_BUCKET: mediaBucket,
    CHAPTER_WORKFLOW: chapterWorkflow,
    AUDIO_WORKFLOW: audioWorkflow,
    CORS_ORIGIN: Config.String("CORS_ORIGIN"),
    BETTER_AUTH_SECRET: Config.Redacted("BETTER_AUTH_SECRET"),
    BETTER_AUTH_URL: Config.String("BETTER_AUTH_URL"),
    GEMINI_API_KEY: Config.Redacted("GEMINI_API_KEY").pipe(Config.withDefault(Redacted.make(""))),
    ELEVENLABS_API_KEY: Config.Redacted("ELEVENLABS_API_KEY").pipe(
      Config.withDefault(Redacted.make("")),
    ),
  },
  dev: {
    port: 3000,
  },
});

export type ServerEnv = Cloudflare.InferEnv<typeof server>;

const webDomain = process.env.WEB_DOMAIN?.trim() || undefined;

export const web = Cloudflare.Website.Vite("web", {
  rootDir: "../../apps/web",
  ...(webDomain ? { domain: webDomain } : {}),
  compatibility: {
    flags: ["nodejs_compat", "global_fetch_strictly_public"],
  },
  env: {
    API: server,
  },
  dev: {
    port: 3001,
  },
});

export type WebEnv = Cloudflare.InferEnv<typeof web>;

export default Alchemy.Stack(
  "MangaVox",
  {
    providers: Cloudflare.providers(),
    state: Cloudflare.state(),
  },
  Effect.gen(function* () {
    const webWorker = yield* web;

    return {
      web: webWorker.url,
    };
  }),
);
