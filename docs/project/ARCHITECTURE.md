# Architecture

Modular monolith on Cloudflare Workers, scaffolded with Better-T-Stack. See
[DECISIONS](DECISIONS.md) for why.

## Core architecture & stack

| Layer              | Technology                                                    | Role                                                                                                       |
| ------------------ | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Web App**        | Solid 2 + Vite+ + Tailwind 4 + `@ui-sdk/solid` + `pdfjs-dist` | Client-side PDF-to-WebP splitter, character voice UI, synced audio + bubble highlight reader               |
| **API & Server**   | Hono 5 + oRPC 1.17 + Better Auth 1.7 + `evlog` + `varlock`    | Private Worker (`workersDev: false`) bound to `apps/web` via Service Binding (`API`)                       |
| **Database**       | Drizzle ORM 1.0 rc on Cloudflare D1                           | Volumes, chapters, pages, panels, speech bubbles (text, box, speaker, emotion, timing), voice maps, quotas |
| **Storage**        | Private Cloudflare R2                                         | User-scoped page WebP images and content-hashed ElevenLabs audio + timestamp JSON                          |
| **Async Pipeline** | Cloudflare Workflows                                          | Durable per-chapter/per-page vision parsing and ElevenLabs TTS generation                                  |
| **AI Providers**   | Vision VLM (Gemini 2.5 Flash default) + ElevenLabs TTS        | Panel/bubble/speaker/emotion extraction + expressive voice synthesis with timestamps                       |
| **Infra**          | Alchemy 2 (`packages/infra/alchemy.run.ts`)                   | Provisions D1, R2, Workflows, private server Worker, and web Worker (no Wrangler)                          |

## Repository layout

| Path              | Role                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/web`        | Solid 2 SSR app, its own Worker (dev `:3001`). Filesystem routes in `src/routes`, oRPC client in `src/utils/orpc.ts`, auth client in `src/lib/auth-client.ts`.                                                                                                                                                                                                                                                           |
| `apps/server`     | Hono Worker (dev `:3000`). Entry `src/index.ts`, oRPC `/rpc`, OpenAPI `/api-reference`, Better Auth `/api/auth/*`, evlog logging.                                                                                                                                                                                                                                                                                        |
| `packages/api`    | oRPC routers and `publicProcedure` / `protectedProcedure`. Context = `{ session, db }`. Domain modules go here.                                                                                                                                                                                                                                                                                                          |
| `packages/auth`   | Better Auth configuration (`src/index.ts`, `src/client.ts`) backed by Drizzle ORM.                                                                                                                                                                                                                                                                                                                                       |
| `packages/db`     | Drizzle schema (`src/schema`), relations (`src/relations.ts`), migrations (`src/migrations`), drizzle-kit config.                                                                                                                                                                                                                                                                                                        |
| `packages/infra`  | Alchemy stack (`alchemy.run.ts`): D1 (`DB`), private R2 bucket (`MEDIA_BUCKET`, `publicAccess: false`), private server Worker (`workersDev: false`, no custom domain), web `Website.Vite` Worker (optional `mangavox.ar7al.dev`) with `API` Service Binding (`ServerEnv` / `WebEnv` inferred via `Cloudflare.InferEnv`). Workflows (`CHAPTER_WORKFLOW`) join in Phase 3 once `ChapterWorkflow` is exported. No wrangler. |
| `packages/config` | Shared `tsconfig.base.json`.                                                                                                                                                                                                                                                                                                                                                                                             |

## Execution flow

```text
User drops Manga PDF in Solid 2 Web App (apps/web)
  └─> pdfjs-dist renders pages to WebP in browser
        └─> Same-origin upload/presign via apps/web -> API Service Binding -> apps/server
              └─> Private R2 stores page WebPs; D1 records volume/chapter/pages
                    └─> Cloudflare Workflow (per chapter):
                          1. Vision adapter extracts ordered panels, bubble [x,y,w,h], text, speaker, emotion -> D1
                          2. Voice casting maps characters -> ElevenLabs voice IDs
                          3. ElevenLabs adapter generates audio + timestamps (cached in R2 by content hash)
                          4. D1 marks chapter ready
  └─> Solid 2 Reader fetches short-lived media URLs + timing JSON -> plays audio & highlights active bubble
```

## Where code goes

Never dump files flat into `src/`. Follow this layout across all apps and packages:

- **Server Worker (`apps/server/src/`):**
  - `index.ts`: thin Worker entrypoint (`{ fetch, scheduled, queue, ... }` + Workflow class exports) — no business logic.
  - `http/`: `app.ts` (Hono app wiring `/rpc`, `/api-reference`, `/api/auth/*`), `http/middleware/`
    (origin guard, security headers, rate limit, request/error logging), `http/routes/` (non-oRPC
    HTTP routes such as R2 media streaming/signed-upload routes).
  - `jobs/`: background dispatch (Cloudflare Workflow definitions & triggers).
  - `adapters/`: Cloudflare binding and external provider glue (D1, R2, Workflows, Vision VLM,
    ElevenLabs TTS) mapped into runtime-agnostic ports.
- **Domain logic & API (`packages/api/src/`):** one folder per module in `modules/<module>/`
  (e.g. `volumes`, `pages`, `analysis`, `voices`, `playback`, `quotas`):
  - `<module>.schemas.ts`: Zod input/output schemas (`.strict()`).
  - `<module>.service.ts`: Drizzle queries and domain rules, scoped to the authenticated user.
  - `<module>.router.ts`: thin `publicProcedure` / `protectedProcedure` handlers; mounted in
    `packages/api/src/routers/index.ts`.
  - `<module>.ports.ts`: runtime-agnostic interfaces for Vision VLM, ElevenLabs, R2, Workflows.
  - `<module>.test.ts`: oRPC, service, and ownership tests.
    Shared non-API logic may become a new `packages/*`. Never put business logic in Hono route
    handlers or UI components.
- **Database tables (`packages/db/src/`):** `schema/<module>.ts`, exported from `schema/index.ts`;
  relations defined in `relations.ts`.
- **Cloudflare resources (`packages/infra/`):** declared in `alchemy.run.ts` only.
- **Web UI (`apps/web/src/`):**
  - `components/ui/` (styled `@ui-sdk/solid` base components) and `components/app-shell/` (signed-in layout).
  - `features/<feature>/` (`library`, `uploader`, `voices`, `reader` — screens, local state, data hooks, client validation, tests).
  - `routes/(public)/` and `routes/(app)/` (auth-guarded): keep route files thin — render feature
    pages from `features/`.
  - `lib/` (auth client, API proxy, security headers, PDF splitter) and `utils/` (oRPC client).

## Versions (Phase 0 audit)

- **Package manager:** `bun@1.5.0`
- **Build & tooling:** `vite-plus@1.12.0`, `vite` (`npm:@voidzero-dev/vite-plus-core@8.4.5000`), `rolldown@1.6.0`, `typescript@^6.0.3`, `varlock@1.26.0`
- **Frontend (`apps/web`):** `solid-js@^2.0.6`, `@solidjs/web@^2.0.6`, `@solidjs/router@^2.0.1`, `@solidjs/meta@^2.0.0`, `@tanstack/solid-query@6.0.0-rc.7`, `tailwindcss@^4.3.5`, `filesystem-routing@0.5.0`
- **Server (`apps/server`):** `hono@^5.0.5`, `evlog@^2.41.0`, `@orpc/server@^1.17.4`, `@orpc/openapi@^1.17.4`, `@orpc/zod@^1.17.4`, `better-auth@1.7.32`, `zod@^4.6.7`, `tsdown@^0.23.12`
- **Database (`packages/db`):** `drizzle-orm@1.0.0-rc.6`, `drizzle-kit@1.0.0-rc.6`
- **Infra (`packages/infra`):** `alchemy@2.0.0-beta.88`, `@alchemy.run/cloudflare@2.0.0-beta.88`, `effect@4.2.2`
- **Better-T-Stack scaffold:** `3.49.9`

## Known risks and gaps

- **Web proxy cutover (Issue #2):** `packages/infra/alchemy.run.ts` now configures `apps/server`
  with `workersDev: false` and binds it to `apps/web` via the `API` Service Binding (`WebEnv`).
  `apps/web` still references `VITE_SERVER_URL` in its client code until Issue #2 wires up the
  same-origin proxy over `env.API`.
- **Cloudflare Workflows binding timing:** `@alchemy.run/cloudflare@2.0.0-beta.88` supports
  Workflows in both production and local dev (`LocalWorkerProvider` + workerd Workflow Engine
  DO), but requires the host Worker to export the declared `WorkflowEntrypoint` class.
  `CHAPTER_WORKFLOW` will be added to `server.env` in Phase 3 alongside the `ChapterWorkflow`
  export in `apps/server/src/index.ts` (see [ADR-009](DECISIONS.md)).
- **Vision bounding-box precision:** Multimodal VLMs can occasionally drift on dense manga
  pages; keep the vision adapter behind a port and store normalized `[0..1000]` coordinates with
  an easy manual/retry fallback in Phase 4.
- **ElevenLabs cost control:** Enforce server-side per-user page/character quotas before
  starting any TTS Workflow step and cache audio by content hash in R2.
