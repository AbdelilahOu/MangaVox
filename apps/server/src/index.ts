import { createApp } from "./http/app";

export { AudioWorkflow } from "./jobs/audio-workflow";
export { ChapterWorkflow } from "./jobs/chapter-workflow";

const app = createApp();

export default {
  fetch: app.fetch,
};
