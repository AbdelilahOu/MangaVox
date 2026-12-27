import { initLogger, log as rootLog } from "evlog";
import { createAuthMiddleware, type BetterAuthInstance } from "evlog/better-auth";
import { evlog, type EvlogVariables } from "evlog/hono";
import type { Context, MiddlewareHandler } from "hono";

import { EVLOG_REDACT_CONFIG, redactSensitiveData } from "./redaction";

let loggerInitialized = false;

export function ensureLoggerInitialized(): void {
  if (loggerInitialized) {
    return;
  }
  initLogger({
    env: { service: "MangaVox-server" },
    redact: EVLOG_REDACT_CONFIG,
  });
  loggerInitialized = true;
}

export function createRequestLoggingMiddleware(): MiddlewareHandler {
  ensureLoggerInitialized();
  return evlog({
    redact: EVLOG_REDACT_CONFIG,
  });
}

export function createAuthIdentityMiddleware(
  getAuth: () => BetterAuthInstance,
): MiddlewareHandler<EvlogVariables> {
  return async (c, next) => {
    const identifyUser = createAuthMiddleware(getAuth(), {
      exclude: ["/api/auth/**"],
      maskEmail: true,
    });
    await identifyUser(c.get("log"), c.req.raw.headers, c.req.path);
    await next();
  };
}

export function logServerError(
  context: string,
  error: unknown,
  honoContext?: Context<EvlogVariables>,
): void {
  const sanitized = redactSensitiveData(error);
  const requestLog = honoContext?.get("log");

  if (requestLog) {
    requestLog.set({
      errorContext: context,
      error: sanitized,
    });
    return;
  }

  rootLog.error({
    context,
    error: sanitized,
  });
}
