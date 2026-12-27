import { describe, expect, it } from "vite-plus/test";

import { buildAllowedOrigins, validateOriginRequest } from "./origin-guard";

describe("origin & CSRF guard", () => {
  const allowedOrigins = buildAllowedOrigins([
    "https://mangavox.ar7al.dev",
    "http://localhost:3001/",
  ]);

  it("allows safe HTTP methods without Origin or Referer headers", () => {
    for (const method of ["GET", "HEAD", "OPTIONS"]) {
      const request = new Request("https://mangavox.ar7al.dev/rpc/healthCheck", { method });
      expect(validateOriginRequest(request, allowedOrigins)).toEqual({
        allowed: true,
        reason: "safe-method",
      });
    }
  });

  it("allows mutating requests from an allowed Origin", () => {
    const request = new Request("https://mangavox.ar7al.dev/rpc/privateData", {
      method: "POST",
      headers: {
        origin: "https://mangavox.ar7al.dev",
        "sec-fetch-site": "same-origin",
      },
    });

    expect(validateOriginRequest(request, allowedOrigins)).toEqual({
      allowed: true,
      reason: "allowed-origin",
      origin: "https://mangavox.ar7al.dev",
    });
  });

  it("rejects mutating requests from an untrusted Origin", () => {
    const request = new Request("https://mangavox.ar7al.dev/rpc/privateData", {
      method: "POST",
      headers: {
        origin: "https://evil.example.test",
      },
    });

    const result = validateOriginRequest(request, allowedOrigins);
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe("disallowed-origin");
  });

  it("rejects mutating requests marked cross-site by Sec-Fetch-Site", () => {
    const request = new Request("https://mangavox.ar7al.dev/api/auth/sign-out", {
      method: "POST",
      headers: {
        origin: "https://mangavox.ar7al.dev",
        "sec-fetch-site": "cross-site",
      },
    });

    expect(validateOriginRequest(request, allowedOrigins)).toEqual({
      allowed: false,
      reason: "cross-site-fetch-metadata",
    });
  });

  it("falls back to Referer origin when Origin header is absent", () => {
    const allowedReq = new Request("https://mangavox.ar7al.dev/rpc/privateData", {
      method: "DELETE",
      headers: {
        referer: "http://localhost:3001/dashboard?tab=volumes",
      },
    });
    expect(validateOriginRequest(allowedReq, allowedOrigins)).toEqual({
      allowed: true,
      reason: "allowed-referer",
      origin: "http://localhost:3001",
    });

    const blockedReq = new Request("https://mangavox.ar7al.dev/rpc/privateData", {
      method: "PATCH",
      headers: {
        referer: "https://attacker.example.test/form",
      },
    });
    expect(validateOriginRequest(blockedReq, allowedOrigins).allowed).toBe(false);
  });

  it("rejects mutating requests missing Origin, Referer, and same-origin Fetch Metadata", () => {
    const request = new Request("https://mangavox.ar7al.dev/rpc/privateData", {
      method: "POST",
    });

    expect(validateOriginRequest(request, allowedOrigins)).toEqual({
      allowed: false,
      reason: "missing-origin",
    });
  });

  it("allows mutating requests with Sec-Fetch-Site: same-origin when Origin is absent", () => {
    const request = new Request("https://mangavox.ar7al.dev/rpc/privateData", {
      method: "POST",
      headers: {
        "sec-fetch-site": "same-origin",
      },
    });

    expect(validateOriginRequest(request, allowedOrigins)).toEqual({
      allowed: true,
      reason: "same-origin-fetch-metadata",
    });
  });
});
