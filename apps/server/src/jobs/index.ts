export { AudioWorkflow } from "./audio-workflow";
export { ChapterWorkflow } from "./chapter-workflow";

export const WORKFLOW_BINDINGS = {
  chapter: "CHAPTER_WORKFLOW",
  audio: "AUDIO_WORKFLOW",
} as const;
