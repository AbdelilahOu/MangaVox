import { createApp } from "./http/app";

export { ChapterWorkflow } from "./jobs/chapter-workflow";

const app = createApp();

export default {
  fetch: app.fetch,
};
