// @vitest-environment node
import { describe, expect, it, vi } from "vite-plus/test";

import type { ApiServiceBinding } from "./api-proxy";
import {
  buildLoginRedirectUrl,
  guardProtectedRoute,
  hasValidSession,
  isProtectedAppPath,
} from "./auth-guard";
import { applySecurityHeaders } from "./security-headers";

describe("SSR auth session guard", () => {
  it("identifies protected app routes and ignores public routes", () => {
    expect(isProtectedAppPath("/dashboard")).toBe(true);
    expect(isProtectedAppPath("/dashboard/settings")).toBe(true);
    expect(isProtectedAppPath("/library")).toBe(true);
    expect(isProtectedAppPath("/volumes/vol-1")).toBe(true);
    expect(isProtectedAppPath("/reader/vol-1/ch-1")).toBe(true);
    expect(isProtectedAppPath("/upload")).toBe(true);
    expect(isProtectedAppPath("/upload/chapter")).toBe(true);
    expect(isProtectedAppPath("/voices")).toBe(true);
    expect(isProtectedAppPath("/voices/vol-1")).toBe(true);

    expect(isProtectedAppPath("/")).toBe(false);
    expect(isProtectedAppPath("/login")).toBe(false);
    expect(isProtectedAppPath("/dashboard-preview")).toBe(false);
    expect(isProtectedAppPath("/api/auth/get-session")).toBe(false);
  });

  it("builds safe relative login redirect URLs preserving query params", () => {
    const url = new URL("https://mangavox.ar7al.dev/volumes/vol-1?page=4");
    expect(buildLoginRedirectUrl(url)).toBe("/login?redirect=%2Fvolumes%2Fvol-1%3Fpage%3D4");
  });

  it("redirects unauthenticated requests on protected routes without calling API when cookie is missing", async () => {
    const apiBinding: ApiServiceBinding = {
      fetch: vi.fn(async () => new Response("should not be called", { status: 200 })),
    };

    const request = new Request("https://mangavox.ar7al.dev/dashboard?tab=recent", {
      method: "GET",
    });

    const response = await guardProtectedRoute(request, { apiBinding });

    expect(apiBinding.fetch).not.toHaveBeenCalled();
    expect(response?.status).toBe(302);
    expect(response?.headers.get("location")).toBe("/login?redirect=%2Fdashboard%3Ftab%3Drecent");
    expect(response?.headers.get("cache-control")).toBe("no-store");
  });

  it("redirects when session cookie is present but server returns no active session", async () => {
    const apiBinding: ApiServiceBinding = {
      fetch: vi.fn(
        async () =>
          new Response(JSON.stringify({ session: null, user: null }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      ),
    };

    const request = new Request("https://mangavox.ar7al.dev/library", {
      method: "GET",
      headers: { cookie: "better-auth.session_token=expired-token" },
    });

    const response = await guardProtectedRoute(request, { apiBinding });

    expect(apiBinding.fetch).toHaveBeenCalledTimes(1);
    expect(response?.status).toBe(302);
    expect(response?.headers.get("location")).toBe("/login?redirect=%2Flibrary");
  });

  it("allows authenticated users through to protected routes", async () => {
    const apiBinding: ApiServiceBinding = {
      fetch: vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              session: { id: "sess-1" },
              user: { id: "test-user-1", email: "reader@example.test" },
            }),
            {
              status: 200,
              headers: { "content-type": "application/json" },
            },
          ),
      ),
    };

    const request = new Request("https://mangavox.ar7al.dev/reader/vol-1/ch-1", {
      method: "GET",
      headers: { cookie: "better-auth.session_token=valid-token" },
    });

    expect(await hasValidSession(request, { apiBinding })).toBe(true);
    expect(await guardProtectedRoute(request, { apiBinding })).toBeNull();
  });

  it("does not block public routes", async () => {
    const apiBinding: ApiServiceBinding = {
      fetch: vi.fn(async () => new Response("{}", { status: 200 })),
    };

    const request = new Request("https://mangavox.ar7al.dev/login", { method: "GET" });
    expect(await guardProtectedRoute(request, { apiBinding })).toBeNull();
    expect(apiBinding.fetch).not.toHaveBeenCalled();
  });

  it("redirects unauthenticated SSR requests to /upload and /voices to /login", async () => {
    const apiBinding: ApiServiceBinding = {
      fetch: vi.fn(async () => new Response("should not be called", { status: 200 })),
    };

    const uploadRequest = new Request("https://mangavox.ar7al.dev/upload?volumeId=vol-1", {
      method: "GET",
    });
    const uploadResponse = await guardProtectedRoute(uploadRequest, { apiBinding });

    expect(uploadResponse?.status).toBe(302);
    expect(uploadResponse?.headers.get("location")).toBe(
      "/login?redirect=%2Fupload%3FvolumeId%3Dvol-1",
    );
    expect(uploadResponse?.headers.get("cache-control")).toBe("no-store");

    const voicesRequest = new Request("https://mangavox.ar7al.dev/voices", {
      method: "GET",
    });
    const voicesResponse = await guardProtectedRoute(voicesRequest, { apiBinding });

    expect(voicesResponse?.status).toBe(302);
    expect(voicesResponse?.headers.get("location")).toBe("/login?redirect=%2Fvoices");
    expect(voicesResponse?.headers.get("cache-control")).toBe("no-store");
    expect(apiBinding.fetch).not.toHaveBeenCalled();
  });
});

describe("applySecurityHeaders", () => {
  it("sets standard security headers and HSTS on HTTPS responses", () => {
    const base = new Response("ok", { status: 200 });
    const secured = applySecurityHeaders(base, new URL("https://mangavox.ar7al.dev/dashboard"));

    expect(secured.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(secured.headers.get("X-Frame-Options")).toBe("DENY");
    expect(secured.headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(secured.headers.get("Permissions-Policy")).toBe(
      "camera=(), microphone=(), geolocation=()",
    );
    expect(secured.headers.get("Cross-Origin-Opener-Policy")).toBe("same-origin");
    expect(secured.headers.get("Strict-Transport-Security")).toContain("max-age=31536000");
  });

  it("omits HSTS on plain HTTP local development URLs", () => {
    const base = new Response("ok", { status: 200 });
    const secured = applySecurityHeaders(base, new URL("http://localhost:3001/dashboard"));

    expect(secured.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(secured.headers.get("Strict-Transport-Security")).toBeNull();
  });
});
