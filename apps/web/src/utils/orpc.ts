import type { AppRouterClient } from "@MangaVox/api/routers/index";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { getRequestEvent } from "@solidjs/web";
import { QueryCache, QueryClient } from "@tanstack/solid-query";

import { ENV } from "../env.public";
import { proxyToApi } from "../lib/api-proxy";

const DEFAULT_LOCAL_WEB_ORIGIN = "http://localhost:3001";

export function resolveRpcUrl(): string {
  if (typeof window !== "undefined") {
    return `${window.location.origin}/rpc`;
  }

  const requestUrl = getRequestEvent()?.request.url;
  if (requestUrl) {
    return `${new URL(requestUrl).origin}/rpc`;
  }

  const fallback = ENV.VITE_SERVER_URL?.replace(/\/$/, "") ?? DEFAULT_LOCAL_WEB_ORIGIN;
  return `${fallback}/rpc`;
}

const link = new RPCLink({
  url: () => resolveRpcUrl(),
  headers: () => getRequestEvent()?.request.headers ?? {},
  fetch(url, options) {
    if (typeof window !== "undefined") {
      return fetch(url, {
        ...options,
        credentials: "include",
      });
    }

    const request = url instanceof Request ? url : new Request(url, options);
    const headers = new Headers(request.headers);
    if (!headers.has("origin")) {
      headers.set("origin", new URL(request.url).origin);
    }

    return proxyToApi(
      new Request(request, {
        headers,
      }),
    );
  },
});

export const client: AppRouterClient = createORPCClient(link);

export const orpc = createTanstackQueryUtils(client);

export function createQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => {
        console.error(`Error: ${error.message}`);
      },
    }),
  });
}
