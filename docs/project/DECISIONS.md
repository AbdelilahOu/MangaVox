# Decisions

Short records. Newest last. Format: context → decision → consequence.

## ADR-001 — Keep the Better-T-Stack layout as a modular monolith (Phase 0)

- **Context:** The scaffold provides `apps/web`, `apps/server`, and
  `packages/{api,auth,db,infra,config}`.
- **Decision:** Extend the existing layout. Domain modules live as oRPC routers/services under
  `packages/api/src/modules/<module>/`, or a new `packages/*` when shared outside the API. Never
  put domain logic in Hono route handlers or UI components.
- **Consequence:** No unnecessary restructuring; [ARCHITECTURE](ARCHITECTURE.md) is the source
  of truth.

## ADR-002 — Infrastructure is defined with Alchemy, not wrangler (Phase 0)

- **Context:** The scaffold provisions D1 and both Workers in `packages/infra/alchemy.run.ts`.
- **Decision:** All Cloudflare resources are declared in `packages/infra/alchemy.run.ts`.
- **Consequence:** No `wrangler.toml` / `wrangler.jsonc`. Alchemy is beta (`2.0.0-beta.88`);
  pin its version.

## ADR-003 — Pin pre-release dependencies (Phase 0)

- **Context:** Drizzle 1.0 rc, Solid Query rc, and Alchemy beta are pre-release dependencies.
- **Decision:** Pin exact versions for pre-release packages; upgrades go through their own issue.
- **Consequence:** Upgrades are deliberate and reviewed.

## ADR-004 — Private server Worker behind web Worker Service Binding (Phase 0)

- **Context:** Exposing the API Worker on a separate subdomain or `*.workers.dev` URL expands
  the public attack surface and requires cross-origin cookies / CORS.
- **Decision:** Keep `apps/server` private (`workersDev: false`, no custom domain) and bind it
  to `apps/web` via a Cloudflare Service Binding (`API`) in `packages/infra/alchemy.run.ts`.
  The web Worker (optionally served on `mangavox.ar7al.dev`) proxies `/api/auth/*`, `/rpc/*`,
  and other API routes to the server Worker over the binding.
- **Consequence:** The API is unreachable directly from the outside world; auth cookies stay
  first-party same-origin with no CORS configuration needed.

## ADR-005 — UI SDK (`vercel-labs/ui`) Solid adapter for UI interactions (Phase 0)

- **Context:** Hand-rolling accessible focus management, keyboard navigation, overlays, menus,
  and dialogs is error-prone. `@ui-sdk/solid` targets Solid 2 natively.
- **Decision:** Use `@ui-sdk/solid` + `@ui-sdk/core` (unstyled, styled with Tailwind 4 in
  `apps/web/src/components/ui`) and follow the `ui-sdk` skill from `vercel-labs/ui`. Pin exact
  versions and never install the React adapter.
- **Consequence:** Rules live in [AGENTS.md](../../AGENTS.md#ui-sdk-vercel-labsui); Vite must
  exclude `@ui-sdk/core` from `optimizeDeps`.

## ADR-006 — Client-side PDF-to-WebP rasterization (Phase 0)

- **Context:** Cloudflare Workers have a 128 MB memory limit and cannot run native C++ PDF
  rasterizers (`poppler`/`pdfium`).
- **Decision:** Convert user-uploaded manga PDFs into WebP page images directly in the browser
  using `pdfjs-dist` before uploading to private R2 storage.
- **Consequence:** Zero server CPU/memory cost for PDF splitting and better free-tier headroom;
  browser memory must be managed by rendering and uploading pages sequentially or in small batches.

## ADR-007 — ElevenLabs TTS with timestamps & R2 content-hash caching (Phase 0)

- **Context:** Manga dialogue needs expressive, multi-character voices and tight audio-to-bubble
  highlighting sync, which standard Workers AI TTS does not yet match.
- **Decision:** Use ElevenLabs (with timestamps endpoint) behind a runtime-agnostic TTS port in
  `packages/api`, guarded by per-user page/character quotas and cached in R2 by content hash.
- **Consequence:** High-quality expressive playback with exact highlighting sync and bounded
  API spend; swapping or adding a BYOK mode later requires no schema rewrite.

## ADR-008 — Multimodal Vision VLM behind a swappable port (Phase 0)

- **Context:** Manga pages require right-to-left reading order, panel segmentation, speaker
  attribution, emotion tagging, and speech-bubble bounding boxes.
- **Decision:** Default to Gemini 2.5 Flash for structured JSON + spatial grounding, accessed
  through a `VisionParserPort` interface so Workers AI vision or other models can be swapped in.
- **Consequence:** Accurate bubble coordinates and emotion tags from day one without vendor lock-in.

## ADR-009 — Alchemy `2.0.0-beta.88` bindings: private server, R2, and Workflows (Phase 1)

- **Context:** Phase 1 needed to verify `@alchemy.run/cloudflare@2.0.0-beta.88` support for a
  private server Worker, a Service Binding from `apps/web`, a private R2 bucket, and Cloudflare
  Workflows (including local dev simulation).
- **Decision:**
  - **Private server Worker & `BETTER_AUTH_URL`:** Configure `apps/server` with
    `workersDev: false` and no custom domain or stack URL output. Because Alchemy's
    `WorkerProvider` throws when `Cloudflare.Worker.URL` is bound on a Worker with
    `workersDev: false` and no custom domain, provide `BETTER_AUTH_URL` via
    `Config.String("BETTER_AUTH_URL")` (set to the public web origin) and import it in
    `packages/infra/.env.schema`.
  - **Service Binding:** Bind `API: server` on `Cloudflare.Website.Vite("web", ...)` and export
    `WebEnv = Cloudflare.InferEnv<typeof web>` (infers `API` as a Cloudflare `Service`
    fetcher), replacing `VITE_SERVER_URL` in `packages/infra/alchemy.run.ts`.
  - **Private R2 bucket:** Declare `Cloudflare.R2.Bucket("media", { publicAccess: false })` and
    bind it as `MEDIA_BUCKET` on `apps/server` (inferred as `R2Bucket` in `ServerEnv` and
    `apps/server/cloudflare-env.d.ts`).
  - **Cloudflare Workflows:** Confirmed full native support in
    `@alchemy.run/cloudflare@2.0.0-beta.88` for both production
    (`Cloudflare.Workflow<Params>("ChapterWorkflow", { className: "ChapterWorkflow" })`,
    inferred as `Workflow<Params>`) and local dev simulation (`LocalWorkerProvider` lowers
    locally-hosted workflows onto `@alchemy.run/cloudflare-runtime`'s local workerd Workflow
    Engine DO with persisted instance state and `nodejs_compat`). Defer adding
    `CHAPTER_WORKFLOW` to `server.env` until Phase 3 exports `ChapterWorkflow extends
    WorkflowEntrypoint` from `apps/server/src/index.ts`, since workerd and Cloudflare reject
    locally-hosted workflow bindings whose class is not exported by the host Worker.
- **Consequence:** `apps/server` is private with typed `DB` and `MEDIA_BUCKET` bindings,
  `apps/web` has a typed `API` Service Binding ready for Issue #2, and Phase 3 can add
  `CHAPTER_WORKFLOW` directly in Alchemy without workarounds or Wrangler.
