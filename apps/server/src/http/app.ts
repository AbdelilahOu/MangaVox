import { appRouter } from "@MangaVox/api/routers/index";
import { OpenAPIHandler } from "@orpc/openapi/fetch";
import { OpenAPIReferencePlugin } from "@orpc/openapi/plugins";
import { onError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4";
import type { BetterAuthInstance } from "evlog/better-auth";
import type { EvlogVariables } from "evlog/hono";
import { Hono } from "hono";

import { ENV, createAuth, createRequestContext } from "../adapters";
import {
  createAuthIdentityMiddleware,
  createOriginGuard,
  createRequestLoggingMiddleware,
  logServerError,
  securityHeaders,
} from "./middleware";
import { registerAudioRoutes, registerHealthRoutes, registerMediaRoutes } from "./routes";

export const apiHandler = new OpenAPIHandler(appRouter, {
  plugins: [
    new OpenAPIReferencePlugin({
      schemaConverters: [new ZodToJsonSchemaConverter()],
    }),
  ],
  interceptors: [
    onError((error) => {
      logServerError("orpc.openapi", error);
    }),
  ],
});

export const rpcHandler = new RPCHandler(appRouter, {
  interceptors: [
    onError((error) => {
      logServerError("orpc.rpc", error);
    }),
  ],
});

export function createApp(): Hono<EvlogVariables> {
  const app = new Hono<EvlogVariables>();

  app.use("*", createRequestLoggingMiddleware());
  app.use("*", securityHeaders());
  app.use(
    "*",
    createOriginGuard({
      getAllowedOrigins: (request) => [
        ENV.CORS_ORIGIN,
        ENV.BETTER_AUTH_URL,
        new URL(request.url).origin,
      ],
    }),
  );
  app.use(
    "*",
    createAuthIdentityMiddleware(() => createAuth() as unknown as BetterAuthInstance),
  );

  app.on(["POST", "GET"], "/api/auth/*", (c) => createAuth().handler(c.req.raw));

  app.use("/*", async (c, next) => {
    const pathname = c.req.path;
    if (!pathname.startsWith("/rpc") && !pathname.startsWith("/api-reference")) {
      await next();
      return;
    }

    const context = await createRequestContext(c.req.raw);

    const rpcResult = await rpcHandler.handle(c.req.raw, {
      prefix: "/rpc",
      context,
    });

    if (rpcResult.matched) {
      return c.newResponse(rpcResult.response.body, rpcResult.response);
    }

    const apiResult = await apiHandler.handle(c.req.raw, {
      prefix: "/api-reference",
      context,
    });

    if (apiResult.matched) {
      return c.newResponse(apiResult.response.body, apiResult.response);
    }

    await next();
  });

  registerHealthRoutes(app);
  registerMediaRoutes(app);
  registerAudioRoutes(app);

  app.onError((error, c) => {
    logServerError("http.unhandled", error, c);
    return c.json(
      {
        error: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred.",
      },
      500,
    );
  });

  return app;
}
