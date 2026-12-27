import type { ChapterWorkflowPort } from "@MangaVox/api/modules/analysis/analysis.ports";
import type { ChapterParseWorkflowParams } from "@MangaVox/api/modules/analysis/analysis.schemas";

export function createChapterWorkflowAdapter(
  workflow: Workflow<ChapterParseWorkflowParams>,
): ChapterWorkflowPort {
  return {
    async enqueueChapterParse(params: ChapterParseWorkflowParams) {
      const instance = await workflow.create({ params });
      return { instanceId: instance.id };
    },
  };
}
