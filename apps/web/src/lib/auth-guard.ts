import { proxyToApi, type ProxyApiOptions } from "./api-proxy";

export const PROTECTED_ROUTE_PREFIXES = [
  "/dashboard",
  "/library",
  "/volumes",
  "/reader",
  "/upload",
  "/voices",
] as const;

export function isProtectedAppPath(pathname: string): boolean {
  return PROTECTED_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function buildLoginRedirectUrl(requestUrl: URL): string {
  const target = `${requestUrl.pathname}${requestUrl.search}`;
  const redirect = new URL("/login", requestUrl.origin);
  if (target && target !== "/") {
    redirect.searchParams.set("redirect", target);
  }
  return `${redirect.pathname}${redirect.search}`;
}

export async function hasValidSession(
  request: Request,
  options: ProxyApiOptions = {},
): Promise<boolean> {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader || cookieHeader.trim().length === 0) {
    return false;
  }

  const incomingUrl = new URL(request.url);
  const sessionUrl = new URL("/api/auth/get-session", incomingUrl.origin);
  const sessionRequest = new Request(sessionUrl.toString(), {
    method: "GET",
    headers: {
      cookie: cookieHeader,
      accept: "application/json",
    },
  });

  try {
    const response = await proxyToApi(sessionRequest, options);
    if (!response.ok) {
      return false;
    }

    const payload = (await response.json()) as {
      session?: { id?: string } | null;
      user?: { id?: string } | null;
    } | null;

    return Boolean(payload?.session && payload?.user?.id);
  } catch {
    return false;
  }
}

export async function guardProtectedRoute(
  request: Request,
  options: ProxyApiOptions = {},
): Promise<Response | null> {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    return null;
  }

  const requestUrl = new URL(request.url);
  if (!isProtectedAppPath(requestUrl.pathname)) {
    return null;
  }

  const authenticated = await hasValidSession(request, options);
  if (authenticated) {
    return null;
  }

  return new Response(null, {
    status: 302,
    headers: {
      location: buildLoginRedirectUrl(requestUrl),
      "cache-control": "no-store",
    },
  });
}
