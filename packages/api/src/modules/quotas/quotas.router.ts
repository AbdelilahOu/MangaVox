import type { Database } from "@MangaVox/db";

import { protectedProcedure } from "../../index";
import { getOrCreateUserQuota, type QuotasRepository } from "./quotas.service";

export type QuotasRouterOptions = {
  getRepo?: (db: Database) => QuotasRepository;
  now?: () => Date;
};

export function createQuotasRouter(options: QuotasRouterOptions = {}) {
  return {
    getMyQuota: protectedProcedure.handler(({ context }) =>
      getOrCreateUserQuota({
        db: context.db,
        userId: context.session.user.id,
        repo: options.getRepo?.(context.db),
        now: options.now,
      }),
    ),
  };
}

export const quotasRouter = createQuotasRouter();
