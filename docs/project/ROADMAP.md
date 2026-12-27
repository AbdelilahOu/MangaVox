# Roadmap

Delivery phases for MangaVox. Issues are linked as they are created.

- **Linear project:** https://linear.app/ir7aln/project/mangavox-73918da57c3b

| Phase   | Milestone                              | Status      |
| ------- | -------------------------------------- | ----------- |
| Phase 0 | Setup & Docs                           | Complete    |
| Phase 1 | Foundation & Infra Spike (#1)          | Complete    |
| Phase 2 | Upload & Manga Parsing (#12)           | Complete    |
| Phase 3 | Voice Casting & ElevenLabs Audio (#23) | Complete    |
| Phase 4 | Synced Reader & Polish (#34)           | In Progress |

## Phase 0 — complete

Initial Better-T-Stack scaffold and documentation foundation (`AGENTS.md`, `CLAUDE.md`, and
`docs/project/`). Baseline findings in [ARCHITECTURE](ARCHITECTURE.md) and
[DECISIONS](DECISIONS.md).

## Phase 1 — complete (#1)

- #3 (#8) Spike: Alchemy `2.0.0-beta.88` support and local simulation for private R2 bucket (`MEDIA_BUCKET`),
  Cloudflare Workflows (documented in `ADR-009`), and private `apps/server` (`workersDev: false`) behind
  `apps/web` `API` Service Binding
- #4 (#7) Test harness: API/oRPC, domain services, ownership helpers (`packages/api`), and Solid 2 UI
  component tests (`apps/web`); no `packages/db` or `packages/infra` test suites
- #5 (#10) UI foundation: `@ui-sdk/solid@0.1.0-beta.26` + `@ui-sdk/core@0.1.0-beta.26`,
  Tailwind 4 `@theme` design tokens, styled `components/ui` wrappers, `AppShell`, and `(public)`/`(app)` routes
- #2 (#11) Auth & proxy hardening: `apps/server/src/` layout (`http/`, `jobs/`, `adapters/`), same-origin
  web Worker `API` proxy, SSR session guard, Origin/CSRF checks, security headers, and `evlog` redaction
- #6 (#9) CI workflow: `.github/workflows/ci.yml` running `env:generate`, `check`, `test`, and `build` on PRs and `main`

## Phase 2 — complete (#12)

- #13 (#18) D1 schema & migrations for volumes, chapters, pages, panels, speech bubbles, and characters
- #14 (#19) Volumes, chapters & private R2 page upload API + media streaming routes
- #15 (#20) Vision parser port, Gemini 2.5 Flash adapter & Cloudflare Workflow (`ChapterWorkflow`) for
  per-chapter parsing (RTL/LTR panel ordering, normalized bubble bounding boxes, speaker attribution, emotion tagging)
- #16 (#22) Client-side `pdfjs-dist` PDF/image-to-WebP splitter & batch uploader UI (`/upload`)
- #17 (#21) Private library screen showing volumes, chapters, and live processing status (`/dashboard`)

## Phase 3 — complete (#23)

- #24 (#29) Fix: Align `completeUpload` -> `startChapterParse` status transition & guard `/upload` & `/voices` in SSR middleware
- #25 (#30) D1 schema & migrations for audio assets, bubble audio links & user TTS quotas
- #26 (#31) Quotas & character voice casting API (`packages/api/src/modules/quotas` & `voices`)
- #27 (#32) ElevenLabs TTS + timestamps adapter, R2 content-hash dedup, `AudioWorkflow` & private `/api/media/audio/:id` routes
- #28 (#33) Voice casting & audio generation UI (`/volumes/:volumeId/voices`) + Library link

## Phase 4 — Synced Reader & Polish (#34)

- #35 Playback API module (`packages/api/src/modules/playback`): unified chapter reader manifest & reading-direction toggle
- #36 Auth & UI polish: same-origin Better Auth `sameSite: "lax"` cookies & migrate legacy auth forms/user menu to `~/components/ui`
- #37 Interactive Solid 2 synced manga reader (`/reader/:chapterId`): SVG bubble highlighting, ElevenLabs timestamp sync, scrubbing, RTL/LTR toggle & retry
- #38 Library & Voices reader entry points: wire Read / Listen links to `/reader/:chapterId`
