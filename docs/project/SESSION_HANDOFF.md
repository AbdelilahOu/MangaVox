# Session handoff

How to end a session so the next one (or the orchestrator) can continue without the transcript.

## Report template

Put this in the PR body or final message. Keep it under ~20 lines.

```text
Issue:     #<n> <title>
Branch:    <type>/<n>-<slug>
PR:        <url> (not merged)
Summary:   <2–3 sentences: what changed and why>
Files:     <list or "see PR">
Checks:    bun run check — pass/fail (+ tests run)
Decisions: <anything needing orchestrator approval, or "none">
Follow-ups:<out-of-scope problems found, or "none">
```

## Before handing off

- Update [ACTIVE_WORK](ACTIVE_WORK.md) if the issue's status changed.
- Record lasting choices in [DECISIONS](DECISIONS.md); architecture changes in
  [ARCHITECTURE](ARCHITECTURE.md).
- State plainly what was not done or not verified.

## Latest handoff

- **Phase 1 complete (#1):** All 5 foundation issues merged to `main` via reviewed PRs with green CI:
  `#3` (#8 infra spike & `ADR-009`), `#4` (#7 `vp test` harness for `packages/api` & `apps/web`),
  `#6` (#9 GitHub Actions CI), `#5` (#10 `@ui-sdk/solid` UI foundation & `AppShell`), and `#2` (#11
  server layout refactor, same-origin `API` proxy, SSR session guard, Origin/CSRF & `evlog` redaction).
- **Follow-ups noted:** Tighten Better Auth cookie settings (`sameSite: "lax"`) in `packages/auth/src/index.ts`
  now that auth is same-origin; migrate or retire legacy scaffold components in `apps/web/src/components/`.
- **Next:** Plan and approve Phase 2 issues (Upload & Manga Parsing) from [ROADMAP](ROADMAP.md).
