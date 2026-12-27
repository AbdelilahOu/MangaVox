# MangaVox

MangaVox is a private, bring-your-own (BYO) manga-to-audio web app built on Cloudflare Workers. Drop your own manga PDFs or page images, extract panels, speech bubbles, speakers, and emotions with vision AI, assign character voices, and listen with live speech-bubble highlighting.

Every uploaded volume, page image, script, and audio clip stays private to the authenticated user who uploaded it. There is no public catalog or cross-user file sharing.

## Using the App

1. **Sign up & sign in (`/login`)** — Create an account to access your private library.
2. **Upload manga (`/upload`)** — Drop a PDF or individual page images. PDF pages are converted to WebP directly in your browser using `pdfjs-dist` (zero server-side PDF rasterization) and uploaded to your private R2 storage.
3. **Track parsing (`/dashboard`)** — Monitor chapter processing in your private Library while a Cloudflare Workflow extracts panels, speech bubbles, speakers, and emotions.
4. **Cast voices & generate audio (`/volumes/:volumeId/voices`)** — Map detected characters to ElevenLabs voices and generate expressive audio clips with word-level timestamps.
5. **Read & listen (`/reader/:chapterId`)** — Play a chapter in the Synced Reader with live SVG bubble highlighting, word-synced captions, a playback speed scrubber, RTL/LTR reading toggle, and keyboard shortcuts.

## Tech Stack & AI

| Layer              | Technology                                                                                                                                                                                                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Cloudflare**     | Workers (`apps/web` Solid 2 SSR + private `apps/server` Hono/oRPC behind an `API` Service Binding with no public API URL), D1 (SQLite + Drizzle ORM), private R2 (`MEDIA_BUCKET`), Cloudflare Workflows (`ChapterWorkflow` & `AudioWorkflow`), Alchemy 2 (`packages/infra/alchemy.run.ts`, no Wrangler) |
| **Frontend**       | Solid 2, `@solidjs/router`, `@tanstack/solid-query`, Tailwind 4, `@ui-sdk/solid`, browser-only `pdfjs-dist`                                                                                                                                                                                             |
| **AI Providers**   | Google Gemini (`gemini-3.5-flash-lite` via `VisionParserPort`) for panel, bubble, speaker, and emotion extraction; ElevenLabs TTS (`/with-timestamps` via `TtsPort`) for expressive voices and word timing JSON, guarded by per-user monthly quotas and per-user R2 content-hash caching                |
| **Auth & Tooling** | Better Auth (same-origin cookies), Bun `1.5.0`, Vite+, `evlog` (with secret/PII redaction), `varlock`                                                                                                                                                                                                   |

## Local Development

### Prerequisites

- [Bun](https://bun.sh/) `1.5.0`
- [Node.js](https://nodejs.org/) `24+`

### Setup

1. Install dependencies:

   ```bash
   bun install
   ```

2. Create `apps/server/.env` (see [apps/server/.env.schema](apps/server/.env.schema)):

   ```bash
   NODE_ENV=development
   BETTER_AUTH_SECRET="<generate-at-least-32-random-chars>"
   BETTER_AUTH_URL="http://localhost:3001"
   CORS_ORIGIN="http://localhost:3001"
   GEMINI_API_KEY="<your-gemini-api-key>"
   ELEVENLABS_API_KEY="<your-elevenlabs-api-key>"
   ```

   You can generate `BETTER_AUTH_SECRET` with `openssl rand -base64 32`. `GEMINI_API_KEY` and `ELEVENLABS_API_KEY` are optional if you only want to boot the app without running vision parsing or TTS generation.

3. Start the web and server Workers locally:

   ```bash
   bun run dev
   ```

   Open `http://localhost:3001` in your browser. All `/api/auth/*`, `/rpc/*`, and media requests are proxied same-origin from `apps/web` to `apps/server` over the `API` Service Binding.

### Common Commands

- `bun run dev` — Run both Workers in local dev mode
- `bun run check` — Run Vite+ lint/format checks and workspace type checks
- `bun run test` — Run API and web test suites
- `bun run build` — Build the workspace
- `bun run format` — Format the repository with Vite+
- `bun run db:generate` — Generate Drizzle D1 migrations after schema changes
- `bun run env:generate` — Regenerate `varlock` TypeScript env types after editing `.env.schema`

## Self-Hosting on Cloudflare

MangaVox deploys to your own Cloudflare account with [Alchemy](https://alchemy.run/) (`packages/infra/alchemy.run.ts`) and GitHub Actions (`.github/workflows/deploy.yml`).

### 1. Fork or clone the repository

```bash
git clone https://github.com/AbdelilahOu/MangaVox.git
cd MangaVox
```

### 2. Create a Cloudflare Account API Token

In the Cloudflare Dashboard, go to **My Profile → API Tokens → Create Token** (Custom Token) with these **Account** permissions:

- **Workers Scripts:** Read & Write
- **D1:** Read & Write
- **Workers R2 Storage:** Read & Write
- **Workers KV Storage:** Write
- **Workers Observability:** Write
- **Account Settings:** Read
- **Secrets Store:** Read & Write (used for Alchemy state)

If you want to bind a custom domain (`WEB_DOMAIN`), also include these **Zone** permissions for that zone:

- **Zone:** Read
- **DNS:** Write
- **Workers Routes:** Write
- **SSL and Certificates:** Write

### 3. Configure GitHub Actions Secrets & Variables

Using the [GitHub CLI](https://cli.github.com/) in your fork:

```bash
# Secrets
gh secret set CLOUDFLARE_API_TOKEN --body "<your-cloudflare-api-token>"
gh secret set BETTER_AUTH_SECRET --body "<32-plus-char-random-secret>"
gh secret set ALCHEMY_PASSWORD --body "<strong-passphrase-for-alchemy-state>"
gh secret set GEMINI_API_KEY --body "<your-gemini-api-key>"
gh secret set ELEVENLABS_API_KEY --body "<your-elevenlabs-api-key>"

# Variables
gh variable set CLOUDFLARE_ACCOUNT_ID --body "<your-account-id>"
gh variable set BETTER_AUTH_URL --body "https://mangavox.example.com"
gh variable set CORS_ORIGIN --body "https://mangavox.example.com"

# Optional: bind a custom domain on your Cloudflare zone
gh variable set WEB_DOMAIN --body "mangavox.example.com"
```

If you are not using a custom domain, leave `WEB_DOMAIN` unset and set `BETTER_AUTH_URL` and `CORS_ORIGIN` to the `*.workers.dev` URL printed by your first deploy, then re-run the workflow.

### 4. Deploy

Push to `main` or trigger **Actions → Deploy → Run workflow** manually in GitHub.

To deploy directly from your machine instead, export the same environment variables (or configure `apps/server/.env` and `packages/infra/.env`) and run:

```bash
bun run --cwd packages/infra deploy -- --stage prod --yes
```

## Project Structure

```text
MangaVox/
├── apps/
│   ├── web/        # Solid 2 SSR Worker (UI, client-side PDF-to-WebP, same-origin API proxy)
│   └── server/     # Private Hono + oRPC Worker (HTTP routes, Workflows, Gemini/ElevenLabs/R2 adapters)
├── packages/
│   ├── api/        # Domain modules (volumes, pages, analysis, voices, playback, quotas)
│   ├── auth/       # Better Auth configuration
│   ├── db/         # Drizzle D1 schema, relations, and migrations
│   ├── infra/      # Alchemy 2 Cloudflare stack (D1, R2, Workflows, Workers)
│   └── config/     # Shared TypeScript config
└── docs/project/   # Architecture, roadmap, decisions, and workflow docs
```

## License

MIT — see [LICENSE](LICENSE).
