import type { Database } from "@MangaVox/db";

import { protectedProcedure } from "../../index";
import {
  getChapterAnalysisInput,
  retryChapterParseInput,
  retryPageParseInput,
  startChapterParseInput,
} from "./analysis.schemas";
import {
  getChapterAnalysis,
  retryChapterParse,
  retryPageParse,
  startChapterParse,
  type AnalysisRepository,
} from "./analysis.service";

export type AnalysisRouterOptions = {
  getRepo?: (db: Database) => AnalysisRepository;
};

export function createAnalysisRouter(options: AnalysisRouterOptions = {}) {
  return {
    startChapterParse: protectedProcedure
      .input(startChapterParseInput)
      .handler(({ context, input }) =>
        startChapterParse(
          {
            db: context.db,
            userId: context.session.user.id,
            chapterWorkflow: context.chapterWorkflow,
            repo: options.getRepo?.(context.db),
          },
          input,
        ),
      ),

    retryChapterParse: protectedProcedure
      .input(retryChapterParseInput)
      .handler(({ context, input }) =>
        retryChapterParse(
          {
            db: context.db,
            userId: context.session.user.id,
            chapterWorkflow: context.chapterWorkflow,
            repo: options.getRepo?.(context.db),
          },
          input,
        ),
      ),

    retryPageParse: protectedProcedure.input(retryPageParseInput).handler(({ context, input }) =>
      retryPageParse(
        {
          db: context.db,
          userId: context.session.user.id,
          chapterWorkflow: context.chapterWorkflow,
          repo: options.getRepo?.(context.db),
        },
        input,
      ),
    ),

    getChapterAnalysis: protectedProcedure
      .input(getChapterAnalysisInput)
      .handler(({ context, input }) =>
        getChapterAnalysis(
          {
            db: context.db,
            userId: context.session.user.id,
            repo: options.getRepo?.(context.db),
          },
          input,
        ),
      ),
  };
}

export const analysisRouter = createAnalysisRouter();
