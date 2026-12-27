import { createClient, type AuthClient } from "@MangaVox/auth/client";

import { ENV } from "./env.public";

function resolveAuthBaseUrl(): string | undefined {
  if (typeof window !== "undefined") {
    return window.location.origin;
  }
  return ENV.VITE_SERVER_URL;
}

export const authClient: AuthClient = createClient(resolveAuthBaseUrl());
