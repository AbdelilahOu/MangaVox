import type { StartMiddleware } from "@solidjs/vite-plugin";
import { createAPIHandler } from "filesystem-routing/api";
import routes from "virtual:file-routes";

import { isProxiedApiPath, proxyToApi, type ProxyApiOptions } from "./lib/api-proxy";
import { guardProtectedRoute } from "./lib/auth-guard";
import { applySecurityHeaders } from "./lib/security-headers";

const handleAPI = createAPIHandler(routes);

export function createWebMiddleware(options: ProxyApiOptions = {}): StartMiddleware {
  return async (event, next) => {
    const requestUrl = new URL(event.request.url);

    if (isProxiedApiPath(requestUrl.pathname)) {
      const proxiedResponse = await proxyToApi(event.request, options);
      return applySecurityHeaders(proxiedResponse, requestUrl);
    }

    const guardResponse = await guardProtectedRoute(event.request, options);
    if (guardResponse) {
      return applySecurityHeaders(guardResponse, requestUrl);
    }

    const response = await handleAPI(event.request, next);
    return applySecurityHeaders(response, requestUrl);
  };
}

export default createWebMiddleware();
