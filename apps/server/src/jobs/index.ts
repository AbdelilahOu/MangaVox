/**
 * Background jobs and Cloudflare Workflows barrel.
 *
 * Phase 3 will export `ChapterWorkflow extends WorkflowEntrypoint` here and
 * re-export it from `apps/server/src/index.ts` alongside the `CHAPTER_WORKFLOW`
 * binding in `packages/infra/alchemy.run.ts` (see ADR-009).
 */
export const WORKFLOW_BINDINGS = {
  chapter: "CHAPTER_WORKFLOW",
} as const;
