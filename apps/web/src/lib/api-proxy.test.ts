// @vitest-environment node
import { describe, expect, it, vi } from "vite-plus/test";

import { isProxiedApiPath, proxyToApi, type ApiServiceBinding } from "./api-proxy";

describe("api-proxy", () => {
  it("matches /api/auth/*, /rpc/*, /api/*, and /api-reference/* paths only", () => {
    expect(isProxiedApiPath("/api/auth/sign-in/email")).toBe(true);
    expect(isProxiedApiPath("/api/auth")).toBe(true);
    expect(isProxiedApiPath("/rpc/healthCheck")).toBe(true);
    expect(isProxiedApiPath("/rpc")).toBe(true);
    expect(isProxiedApiPath("/api/media/page-1")).toBe(true);
    expect(isProxiedApiPath("/api-reference/spec")).toBe(true);

    expect(isProxiedApiPath("/")).toBe(false);
    expect(isProxiedApiPath("/login")).toBe(false);
    expect(isProxiedApiPath("/dashboard")).toBe(false);
    expect(isProxiedApiPath("/rpc-docs")).toBe(false);
    expect(isProxiedApiPath("/apiary")).toBe(false);
  });

  it("forwards requests over the API Service Binding preserving cookies, origin, and query string", async () => {
    let receivedRequest: Request | undefined;
    const apiBinding: ApiServiceBinding = {
      fetch: vi.fn(async (input) => {
        receivedRequest = input instanceof Request ? input : new Request(input);
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: {
            "content-type": "application/json",
            "set-cookie": "better-auth.session_token=test-token; HttpOnly; Path=/",
          },
        });
      }),
    };

    const incoming = new Request("https://mangavox.ar7al.dev/api/auth/sign-in?foo=bar", {
      method: "POST",
      headers: {
        cookie: "theme=dark",
        origin: "https://mangavox.ar7al.dev",
        "content-type": "application/json",
        connection: "keep-alive",
      },
      body: JSON.stringify({ email: "reader@example.test" }),
    });

    const response = await proxyToApi(incoming, { apiBinding });

    expect(apiBinding.fetch).toHaveBeenCalledTimes(1);
    expect(receivedRequest?.url).toBe("https://mangavox.ar7al.dev/api/auth/sign-in?foo=bar");
    expect(receivedRequest?.method).toBe("POST");
    expect(receivedRequest?.headers.get("cookie")).toBe("theme=dark");
    expect(receivedRequest?.headers.get("origin")).toBe("https://mangavox.ar7al.dev");
    expect(receivedRequest?.headers.get("connection")).toBeNull();
    expect(receivedRequest?.headers.get("x-forwarded-host")).toBe("mangavox.ar7al.dev");
    expect(receivedRequest?.headers.get("x-forwarded-proto")).toBe("https");
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("better-auth.session_token=test-token");
  });

  it("falls back to fallbackOrigin when API Service Binding is absent", async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) => new Response("OK", { status: 200 }),
    );

    const incoming = new Request("http://localhost:3001/rpc/healthCheck?v=1", {
      method: "GET",
      headers: {
        cookie: "better-auth.session_token=local-token",
      },
    });

    const response = await proxyToApi(incoming, {
      apiBinding: null,
      fallbackOrigin: "http://localhost:3000/",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [targetUrl, init] = fetchMock.mock.calls[0] ?? [];
    expect(targetUrl).toBe("http://localhost:3000/rpc/healthCheck?v=1");
    expect(init?.method).toBe("GET");
    expect(new Headers(init?.headers).get("cookie")).toBe("better-auth.session_token=local-token");
    expect(response.status).toBe(200);
  });

  it("returns 503 when neither API binding nor fallbackOrigin is available", async () => {
    const incoming = new Request("https://mangavox.ar7al.dev/rpc/healthCheck", {
      method: "GET",
    });

    const response = await proxyToApi(incoming, {
      apiBinding: null,
      fallbackOrigin: null,
    });

    expect(response.status).toBe(503);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe("API_UNAVAILABLE");
  });
});
