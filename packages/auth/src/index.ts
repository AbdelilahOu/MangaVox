import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import type { Database } from "@MangaVox/db";
import * as schema from "@MangaVox/db/schema/auth";
import { betterAuth } from "better-auth";

export type AuthConfig = {
  BETTER_AUTH_URL: string;
  BETTER_AUTH_SECRET: string;
  CORS_ORIGIN: string;
};

export function resolveCookieAttributes(
  baseURL: string,
  nodeEnv = typeof process !== "undefined" ? process.env?.NODE_ENV : undefined,
) {
  const isHttps = baseURL.trim().toLowerCase().startsWith("https://");
  const isProd = nodeEnv === "production";

  return {
    sameSite: "lax" as const,
    secure: isHttps || isProd,
    httpOnly: true as const,
  };
}

export function createAuth(
  env: AuthConfig,
  database: Database,
  desktopOrigins: readonly string[] = [],
) {
  return betterAuth({
    database: drizzleAdapter(database, {
      provider: "sqlite",
      schema,
    }),
    trustedOrigins: [env.CORS_ORIGIN, ...desktopOrigins],
    emailAndPassword: { enabled: true },
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    advanced: {
      defaultCookieAttributes: resolveCookieAttributes(env.BETTER_AUTH_URL),
    },
    plugins: [],
  });
}

export type Session = ReturnType<typeof createAuth>["$Infer"]["Session"];
