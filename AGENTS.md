# AGENTS.md

Instructions for every agent working in this repository. Read this first, then only the
`docs/project/` files your issue needs.

## Project

MangaVox is a bring-your-own (BYO) manga-to-audio web app on Cloudflare Workers: users drop
their own manga PDFs or page images, the browser splits pages to WebP, a vision model extracts
ordered panels, speech-bubble coordinates, speakers, and emotions, and ElevenLabs generates
expressive audio with timestamps for live bubble highlighting. See
[PRODUCT_OVERVIEW](docs/project/PRODUCT_OVERVIEW.md).

## Context docs

| File                                                         | Read when                       |
| ------------------------------------------------------------ | ------------------------------- |
| [ARCHITECTURE](docs/project/ARCHITECTURE.md)                 | Any code change                 |
| [DEVELOPMENT_WORKFLOW](docs/project/DEVELOPMENT_WORKFLOW.md) | Starting or finishing an issue  |
| [DECISIONS](docs/project/DECISIONS.md)                       | Before changing structure/stack |
| [ROADMAP](docs/project/ROADMAP.md)                           | Planning, picking scope         |
| [ACTIVE_WORK](docs/project/ACTIVE_WORK.md)                   | Checking what is in flight      |
| [SESSION_HANDOFF](docs/project/SESSION_HANDOFF.md)           | Ending a session                |

## Stack rules

- **Runtime:** Cloudflare Workers. Two Workers: `apps/web` (Solid SSR) and `apps/server` (Hono).
- **Private API & domain:** `apps/server` must have **no public URL** (`workersDev: false`, no
  API subdomain). Bind it to `apps/web` via a Cloudflare Service Binding (`API`) in
  `packages/infra/alchemy.run.ts` and proxy `/api/auth/*`, `/rpc/*`, and API routes through the
  web Worker (same-origin, no CORS). Production web apps deploy to `mangavox.ar7al.dev` when enabled.
- **Cloudflare services:** D1 (SQLite metadata, panels, bubbles, voice maps, user quotas), R2
  (private page WebP images + cached ElevenLabs audio and timing JSON), Cloudflare Workflows
  (durable multi-page vision parsing and TTS pipeline), and Workers Service Binding (`API`).
- **Frontend:** Solid 2 (`solid-js` / `@solidjs/web` 2.x), `@solidjs/router`,
  filesystem routes in `apps/web/src/routes`, `@tanstack/solid-query`, Tailwind 4, and
  `pdfjs-dist` for client-side PDF-to-WebP page splitting.
  Solid 2 APIs only; do not copy Solid 1.x or React patterns.
- **API & Server layout:** keep `apps/server/src/` organized into `http/` (`app.ts`, `middleware/`,
  `routes/`), `jobs/` (cron/queues/workflows), and `adapters/` (Cloudflare binding glue and
  external providers: Vision VLM + ElevenLabs) with a thin `index.ts` entry. Put all domain logic
  in `packages/api/src/modules/<module>/` (`schemas`, `service`, `router`, optional `ports`,
  `test`) using `publicProcedure` / `protectedProcedure` and Zod validation. No business logic in
  Hono route handlers or UI.
- **Auth:** Better Auth (`packages/auth`), mounted at `/api/auth/*` on the server Worker.
- **Database:** Drizzle ORM 1.0 rc on D1 (SQLite), relations v2. Schema in
  `packages/db/src/schema`, migrations in `packages/db/src/migrations` via `bun run db:generate`.
  Never hand-edit generated migrations.
- **Infra:** Alchemy 2 (`packages/infra/alchemy.run.ts`). Do not add `wrangler.toml` / wrangler config.
- **Tooling:** Bun (package manager/runtime), Vite+ (`vp`) for dev, build, lint, fmt and task running.
- **Logging:** evlog. Do not add `console.*` in server code; never log secrets, tokens, or PII.
- **Env:** varlock. Each app/package owns a `.env.schema`; run `bun run env:generate` after
  editing one. Never commit secrets (`ELEVENLABS_API_KEY`, vision API keys, `BETTER_AUTH_SECRET`).
- **Dependencies:** pin exact versions for pre-release packages (beta/rc). Ask before adding a
  new top-level dependency that the issue does not call for.

## UI SDK (`vercel-labs/ui`)

- Use `@ui-sdk/solid` + `@ui-sdk/core` for interaction behaviour (focus, keyboard, overlays,
  menus, dialogs, etc.). Do not hand-roll these.
- Components are **unstyled**; style them with Tailwind and the project design tokens.
- Before building a component, read `node_modules/@ui-sdk/solid/docs/llms.txt`, and search
  `core.md` / `rendering.md` (same docs folder) for the parts you use.
- Follow the `ui-sdk` skill from `vercel-labs/ui` (`npx -y skills add vercel-labs/ui --skill ui-sdk`).
- Vite must exclude `@ui-sdk/core` from `optimizeDeps` (`optimizeDeps.exclude`).
- Never install the React adapter.
- Pin exact versions for `@ui-sdk/solid` and `@ui-sdk/core`.
- Styled wrappers live in `apps/web/src/components/ui` (import from `~/components/ui`), tokens
  in `apps/web/src/styles.css` `@theme`. Use them in feature screens; add a wrapper there
  before styling a new UI SDK part.

## Product & safety invariants

- **Strict BYO privacy:** Every uploaded volume, page image, script, and audio clip is strictly
  private to its authenticated owner (`userId` ownership check on every query, mutation, and
  signed-URL route). Never build a shared public manga catalog or cross-user file links.
- **Zero server PDF rasterization:** Never rasterize PDFs inside Cloudflare Workers (128 MB RAM
  limit). Convert PDF pages to WebP in the browser (`pdfjs-dist`) and upload images directly to R2.
- **ElevenLabs cost & abuse protection:** Enforce authenticated per-user page/character quotas
  before triggering TTS jobs, and deduplicate audio in R2 by content hash `(text, voiceId, emotion, model)`
  so unchanged dialogue is never billed twice.
- **No leaked secrets or raw user content in logs:** Redact API keys, auth cookies, signed R2
  URLs, and user dialogue text from `evlog` output.

## Testing

Once the test harness is configured (Phase 1):

- Focus tests on **API/oRPC procedures & domain services (`packages/api`)** and **web UI
  (`apps/web`)**. Do **not** add test suites for `packages/db` (no D1/Miniflare harness) or
  `packages/infra`.
- Run `bun run test` (all tested packages) or `vp test` inside one package.
- Import test APIs from `vite-plus/test`, never from `vitest`.
- Place test files next to the code as `*.test.ts(x)`.
- Use obviously fake data in fixtures (`@example.test` emails, `test-user-*` ids).

## Workflow

Issue → branch → PR. One issue per branch, one PR per issue. Details in
[DEVELOPMENT_WORKFLOW](docs/project/DEVELOPMENT_WORKFLOW.md).

- Branch names: `feat|fix|refactor|docs/<issue>-<slug>`, e.g. `feat/1-infra-spike`.
- PR body contains `Closes #<issue>`, a summary, files changed, checks run and the issue's
  acceptance criteria as a checklist.
- Only the main (orchestrator) session merges, after review.
- Stay inside the issue's scope; list unrelated problems as follow-ups.
- Never claim an issue, branch, PR, test or merge exists unless the operation succeeded.

## Definition of done

- Acceptance criteria of the issue are met.
- `bun run check` passes (`vp check` + type checks). Keep `vp fmt` output.
- Tests added/updated in `packages/api` and/or `apps/web` and passing.
- No secrets or credentials in code, logs, fixtures or docs.
- Docs updated when architecture, decisions or workflow change
  (`ARCHITECTURE.md`, `DECISIONS.md`, `ACTIVE_WORK.md`).
- PR opened against `main`, not merged by the implementing session.
