import { ENV } from "../env.public";

export type ApiServiceBinding = {
  fetch: (input: Request | string | URL, init?: RequestInit) => Promise<Response>;
};

export type ProxyApiOptions = {
  apiBinding?: ApiServiceBinding | null;
  fallbackOrigin?: string | null;
  fetchImpl?: typeof fetch;
};

const PROXIED_PREFIXES = ["/api/auth", "/rpc", "/api", "/api-reference"] as const;

const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

export function isProxiedApiPath(pathname: string): boolean {
  return PROXIED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

async function resolveCloudflareApiBinding(): Promise<ApiServiceBinding | undefined> {
  if (typeof window !== "undefined") {
    return undefined;
  }

  try {
    const specifier = "cloudflare:workers";
    const mod = (await import(/* @vite-ignore */ specifier)) as {
      env?: { API?: ApiServiceBinding };
    };
    return mod.env?.API;
  } catch {
    return undefined;
  }
}

function buildForwardedHeaders(incoming: Request, incomingUrl: URL, stripHost: boolean): Headers {
  const headers = new Headers();

  incoming.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(lower)) {
      return;
    }
    if (stripHost && lower === "host") {
      return;
    }
    headers.append(key, value);
  });

  if (!headers.has("x-forwarded-host")) {
    headers.set("x-forwarded-host", incomingUrl.host);
  }
  if (!headers.has("x-forwarded-proto")) {
    headers.set("x-forwarded-proto", incomingUrl.protocol.replace(":", ""));
  }

  return headers;
}

export async function proxyToApi(
  request: Request,
  options: ProxyApiOptions = {},
): Promise<Response> {
  const incomingUrl = new URL(request.url);
  const apiBinding =
    options.apiBinding !== undefined ? options.apiBinding : await resolveCloudflareApiBinding();

  const method = request.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD" && request.body !== null;

  if (apiBinding) {
    const headers = buildForwardedHeaders(request, incomingUrl, false);
    const requestInit: RequestInit & { duplex?: "half" } = {
      method,
      headers,
      redirect: "manual",
      ...(hasBody ? { body: request.body, duplex: "half" } : {}),
    };
    const forwardedRequest = new Request(incomingUrl.toString(), requestInit);

    return apiBinding.fetch(forwardedRequest);
  }

  const fallbackOrigin = (
    options.fallbackOrigin !== undefined ? options.fallbackOrigin : ENV.VITE_SERVER_URL
  )?.replace(/\/$/, "");

  if (!fallbackOrigin) {
    return new Response(
      JSON.stringify({
        error: "API_UNAVAILABLE",
        message: "API Service Binding is unavailable and no local fallback URL is configured.",
      }),
      {
        status: 503,
        headers: { "content-type": "application/json" },
      },
    );
  }

  const targetUrl = new URL(`${incomingUrl.pathname}${incomingUrl.search}`, `${fallbackOrigin}/`);
  const headers = buildForwardedHeaders(request, incomingUrl, true);
  const fetchFn = options.fetchImpl ?? fetch;
  const fallbackInit: RequestInit & { duplex?: "half" } = {
    method,
    headers,
    redirect: "manual",
    ...(hasBody ? { body: request.body, duplex: "half" } : {}),
  };

  return fetchFn(targetUrl.toString(), fallbackInit);
}
