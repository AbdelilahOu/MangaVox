import type { MiddlewareHandler } from "hono";

export const SERVER_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
};

export function securityHeaders(): MiddlewareHandler {
  return async (c, next) => {
    await next();

    for (const [header, value] of Object.entries(SERVER_SECURITY_HEADERS)) {
      if (!c.res.headers.has(header)) {
        c.res.headers.set(header, value);
      }
    }

    if (
      new URL(c.req.url).protocol === "https:" &&
      !c.res.headers.has("Strict-Transport-Security")
    ) {
      c.res.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
  };
}
