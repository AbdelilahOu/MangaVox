# Roadmap

Delivery phases for MangaVox. Issues are linked as they are created.

- **Linear project:** https://linear.app/ir7aln/project/mangavox-73918da57c3b

| Phase   | Milestone                        | Status      |
| ------- | -------------------------------- | ----------- |
| Phase 0 | Setup & Docs                     | Complete    |
| Phase 1 | Foundation & Infra Spike (#1)    | In Progress |
| Phase 2 | Upload & Manga Parsing           | Planned     |
| Phase 3 | Voice Casting & ElevenLabs Audio | Planned     |
| Phase 4 | Synced Reader & Polish           | Planned     |

## Phase 0 — complete

Initial Better-T-Stack scaffold and documentation foundation (`AGENTS.md`, `CLAUDE.md`, and
`docs/project/`). Baseline findings in [ARCHITECTURE](ARCHITECTURE.md) and
[DECISIONS](DECISIONS.md).

## Phase 1 — Foundation & Cloudflare bindings spike (#1)

- #3 Spike: Alchemy `2.0.0-beta.88` support and local simulation for private R2 bucket, Cloudflare
  Workflows, and private `apps/server` (`workersDev: false`) behind `apps/web` `API` Service Binding
- #4 Test harness: API/oRPC, domain services, ownership helpers (`packages/api`), and Solid 2 UI
  component tests (`apps/web`); no `packages/db` or `packages/infra` test suites
- #5 UI foundation: install `@ui-sdk/solid` + `@ui-sdk/core` + `ui-sdk` skill (`vercel-labs/ui`),
  design tokens, styled `components/ui` wrappers, and app shell
- #2 Auth & proxy hardening: server layout refactor, same-origin web Worker proxy, SSR session
  guard, CSRF/origin checks, and evlog redaction
- #6 CI workflow: `env:generate`, lint, format, type check, tests, and build on PRs

## Phase 2 — Upload & Manga Parsing

- D1 schema & migrations for volumes, chapters, pages, panels, speech bubbles, and characters
- Client-side `pdfjs-dist` PDF/image-to-WebP uploader with batch upload to private R2
- Cloudflare Workflow for per-chapter vision parsing (Gemini 2.5 Flash adapter behind `VisionParserPort`)
- RTL/LTR panel ordering, normalized bubble bounding boxes, speaker attribution, and emotion tagging
- Library screen showing private volumes, chapters, and live processing status

## Phase 3 — Voice Casting & ElevenLabs Audio

- Character roster per volume with automatic & manual ElevenLabs voice assignment
- ElevenLabs TTS + timestamps adapter behind `TtsPort`
- R2 content-hash deduplication for generated MP3 clips and timing JSON
- Server-side per-user page/character quota enforcement (and optional BYOK ElevenLabs key prep)

## Phase 4 — Synced Reader & Polish

- Interactive Solid 2 manga reader with Play/Pause, playback speed, and panel/bubble scrubbing
- Live SVG/canvas speech-bubble highlighting synced to ElevenLabs timestamps and emotion badges
- RTL/LTR reading order toggle, page retry for failed vision/TTS steps, and responsive mobile polish
