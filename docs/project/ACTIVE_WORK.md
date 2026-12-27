# Active work

Update when an issue starts, is blocked, opens a PR or is merged. Keep only open items.

| Issue | Title                                                                         | Status      | Branch / session                | Notes                                       |
| ----- | ----------------------------------------------------------------------------- | ----------- | ------------------------------- | ------------------------------------------- |
| #23   | Phase 3: Voice Casting & ElevenLabs Audio                                     | In progress | Tracking issue                  | Wave 1 (#24, #25) starting; Wave 2/3 queued |
| #24   | Fix: Align `completeUpload` -> `startChapterParse` & SSR `/upload` guard      | In progress | `fix/24-upload-parse-guard`     | Wave 1 isolated subagent                    |
| #25   | D1 schema & migrations for audio assets, bubble audio links & user TTS quotas | In progress | `feat/25-d1-audio-quota-schema` | Wave 1 isolated subagent                    |
| #26   | Quotas & character voice casting API (`quotas` & `voices`)                    | Queued      | —                               | Wave 2 (depends on #25)                     |
| #27   | ElevenLabs TTS + timestamps adapter, R2 dedup, `AudioWorkflow` & audio routes | Queued      | —                               | Wave 2 (depends on #25)                     |
| #28   | Voice casting & audio generation UI (`/volumes/:volumeId/voices`)             | Queued      | —                               | Wave 3 (depends on #26, #27)                |
