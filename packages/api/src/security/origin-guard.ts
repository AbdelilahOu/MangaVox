const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export type OriginValidationReason =
  | "safe-method"
  | "allowed-origin"
  | "allowed-referer"
  | "same-origin-fetch-metadata"
  | "cross-site-fetch-metadata"
  | "disallowed-origin"
  | "disallowed-referer"
  | "missing-origin";

export type OriginValidationResult = {
  allowed: boolean;
  reason: OriginValidationReason;
  origin?: string;
};

export function normalizeOrigin(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function buildAllowedOrigins(
  candidates: readonly (string | null | undefined)[],
): Set<string> {
  const allowed = new Set<string>();
  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }
    for (const part of candidate.split(",")) {
      const normalized = normalizeOrigin(part);
      if (normalized) {
        allowed.add(normalized);
      }
    }
  }
  return allowed;
}

export function validateOriginRequest(
  request: Request,
  allowedOrigins: ReadonlySet<string>,
): OriginValidationResult {
  const method = request.method.toUpperCase();
  if (SAFE_METHODS.has(method)) {
    return { allowed: true, reason: "safe-method" };
  }

  const fetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (fetchSite === "cross-site") {
    return { allowed: false, reason: "cross-site-fetch-metadata" };
  }

  const originHeader = request.headers.get("origin");
  if (originHeader !== null) {
    const normalizedOrigin = normalizeOrigin(originHeader);
    if (!normalizedOrigin || !allowedOrigins.has(normalizedOrigin)) {
      return {
        allowed: false,
        reason: "disallowed-origin",
        origin: originHeader,
      };
    }
    return {
      allowed: true,
      reason: "allowed-origin",
      origin: normalizedOrigin,
    };
  }

  const refererHeader = request.headers.get("referer");
  if (refererHeader !== null) {
    const normalizedReferer = normalizeOrigin(refererHeader);
    if (!normalizedReferer || !allowedOrigins.has(normalizedReferer)) {
      return {
        allowed: false,
        reason: "disallowed-referer",
        origin: refererHeader,
      };
    }
    return {
      allowed: true,
      reason: "allowed-referer",
      origin: normalizedReferer,
    };
  }

  if (fetchSite === "same-origin" || fetchSite === "none") {
    return { allowed: true, reason: "same-origin-fetch-metadata" };
  }

  return { allowed: false, reason: "missing-origin" };
}
