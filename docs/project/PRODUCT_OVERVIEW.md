# Product overview

MangaVox — Bring-your-own (BYO) manga-to-audio reader that extracts panels, speech-bubble
coordinates, characters, and emotions from user-uploaded manga PDFs and turns them into synced,
highlighted ElevenLabs voice playback.

- **Linear project:** https://linear.app/ir7aln/project/mangavox-73918da57c3b

## Users

Manga readers who already own digital manga PDFs or page images and want an immersive,
hands-free or hybrid reading-and-listening experience with expressive character voices and
live speech-bubble highlighting.

## Core workflows

1. **Upload & split (client-side):** User signs in, drops a manga PDF (or page images), and
   the browser converts pages to WebP via `pdfjs-dist` and uploads them to private R2 storage.
2. **Vision parsing:** A Cloudflare Workflow sends each page to a multimodal vision model
   (Gemini 2.5 Flash by default, behind a swappable port) to detect right-to-left (or
   left-to-right) panel order, speech-bubble bounding boxes, dialogue text, speakers, and
   emotions, persisting structured results in D1.
3. **Voice casting & ElevenLabs audio:** Characters are mapped to ElevenLabs voices; the
   Workflow calls ElevenLabs with timestamps to generate expressive audio clips and exact
   bubble/word timing JSON, cached in R2 by content hash.
4. **Synced reader:** User hits Play on a chapter; MangaVox plays each bubble's audio in
   reading order and highlights the active speech bubble on the manga page in real time.

## Free-tier & cost strategy

- **Client-side PDF rasterization:** Zero Worker CPU/memory spent on PDF decoding.
- **Cloudflare free-tier friendly:** D1 for structured metadata, private R2 for WebP pages and
  MP3/timing JSON, and Cloudflare Workflows for durable multi-page processing without Worker
  timeouts.
- **ElevenLabs credit protection:** Strict per-user page/character quotas enforced server-side
  before TTS generation, plus R2 content-hash deduplication so re-plays or retries never bill
  twice (with optional Bring-Your-Own ElevenLabs key later).

## Security & safety guardrails

- **Strict BYO privacy:** All uploads and audio belong solely to the authenticated uploader;
  every API query, mutation, and R2 media URL is ownership-checked and short-lived. No public
  library or cross-user sharing.
- **Private API boundary:** `apps/server` is never exposed publicly (`workersDev: false`); all
  browser requests flow through `apps/web` over a Cloudflare Service Binding (`API`).
- **Secret management:** `ELEVENLABS_API_KEY`, vision model API keys, and `BETTER_AUTH_SECRET`
  are managed via `varlock` and redacted from `evlog`.

See [ROADMAP](ROADMAP.md) for delivery phases.
