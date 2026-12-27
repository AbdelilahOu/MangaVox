import type { AudioWorkflowPort } from "@MangaVox/api/modules/tts/tts.ports";
import type { AudioWorkflowParams } from "@MangaVox/api/modules/tts/tts.schemas";

export function createAudioWorkflowAdapter(
  workflow: Workflow<AudioWorkflowParams>,
): AudioWorkflowPort {
  return {
    async enqueueChapterAudio(params: AudioWorkflowParams) {
      const instance = await workflow.create({ params });
      return { instanceId: instance.id };
    },
  };
}
