import { buildAllowedOrigins, validateOriginRequest } from "@MangaVox/api/security/origin-guard";
import type { EvlogVariables } from "evlog/hono";
import type { MiddlewareHandler } from "hono";

export type OriginGuardOptions = {
  getAllowedOrigins: (request: Request) => readonly (string | null | undefined)[];
};

export function createOriginGuard(options: OriginGuardOptions): MiddlewareHandler<EvlogVariables> {
  return async (c, next) => {
    const allowedOrigins = buildAllowedOrigins(options.getAllowedOrigins(c.req.raw));
    const result = validateOriginRequest(c.req.raw, allowedOrigins);

    if (!result.allowed) {
      const log = c.get("log");
      log?.set({
        security: {
          csrfRejected: true,
          reason: result.reason,
        },
      });
      return c.json(
        {
          error: "FORBIDDEN_ORIGIN",
          message: "Cross-site or untrusted mutating requests are not allowed.",
        },
        403,
      );
    }

    await next();
  };
}
