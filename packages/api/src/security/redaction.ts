export const REDACTED_VALUE = "[REDACTED]";

/**
 * Key names (case-insensitive, ignoring underscores and hyphens) whose values
 * must always be redacted from logs and error metadata.
 */
const SENSITIVE_KEY_EXACT = new Set([
  "cookie",
  "setcookie",
  "authorization",
  "proxyauthorization",
  "xapikey",
  "xiapikey",
  "xauthtoken",
  "apikey",
  "secret",
  "password",
  "passwd",
  "token",
  "accesstoken",
  "refreshtoken",
  "sessiontoken",
  "idtoken",
  "privatekey",
  "signedurl",
  "presignedurl",
  "uploadurl",
  "downloadurl",
  "mediaurl",
  "dialogue",
  "dialoguetext",
  "speechtext",
  "bubbletext",
  "ocrtext",
  "transcript",
  "scripttext",
  "rawtext",
  "ttstext",
]);

const SENSITIVE_KEY_SUFFIXES = ["secret", "token", "password", "passwd", "apikey"];

/**
 * Glob paths passed to evlog's `redact.paths` configuration.
 */
export const EVLOG_REDACT_PATHS: string[] = [
  "cookie",
  "set-cookie",
  "authorization",
  "proxy-authorization",
  "x-api-key",
  "xi-api-key",
  "x-auth-token",
  "**.cookie",
  "**.set-cookie",
  "**.authorization",
  "**.x-api-key",
  "**.xi-api-key",
  "**.apiKey",
  "**.api_key",
  "**.secret",
  "**.token",
  "**.password",
  "**.signedUrl",
  "**.signed_url",
  "**.presignedUrl",
  "**.presigned_url",
  "**.uploadUrl",
  "**.upload_url",
  "**.downloadUrl",
  "**.download_url",
  "**.mediaUrl",
  "**.media_url",
  "**.dialogue",
  "**.dialogueText",
  "**.dialogue_text",
  "**.speechText",
  "**.speech_text",
  "**.bubbleText",
  "**.bubble_text",
  "**.ocrText",
  "**.ocr_text",
  "**.transcript",
  "**.scriptText",
  "**.script_text",
  "**.rawText",
  "**.raw_text",
  "**.ttsText",
  "**.tts_text",
];

/**
 * Regex patterns for sensitive values that may appear inside free-form strings
 * (such as error messages, stack traces, or URLs).
 */
export const SENSITIVE_VALUE_PATTERNS: readonly RegExp[] = [
  // Signed R2 / S3 URLs carrying SigV4 query parameters
  /https?:\/\/[^\s"'<>]*?(?:X-Amz-Signature|X-Amz-Credential|X-Amz-Security-Token)=[^\s"'<>]+/gi,
  // Direct Cloudflare R2 endpoint URLs with query string
  /https?:\/\/[^\s"'<>]*?\.r2\.cloudflarestorage\.com\/[^\s"'<>?]*\?[^\s"'<>]+/gi,
  // Bearer tokens
  /\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi,
  // Better Auth session cookies (and generic session cookies)
  /(?:__Secure-)?better-auth\.[A-Za-z0-9_.-]+=[^;\s"']+/gi,
  // ElevenLabs API keys (sk_...)
  /\bsk_[A-Za-z0-9]{20,}\b/g,
  // Google / Gemini API keys (AIza...)
  /\bAIza[0-9A-Za-z_-]{20,}\b/g,
];

function normalizeKey(key: string): string {
  return key.toLowerCase().replaceAll(/[_-]/g, "");
}

export function isSensitiveKey(key: string): boolean {
  const normalized = normalizeKey(key);
  if (SENSITIVE_KEY_EXACT.has(normalized)) {
    return true;
  }
  return SENSITIVE_KEY_SUFFIXES.some((suffix) => normalized.endsWith(suffix));
}

export function redactString(input: string): string {
  let result = input;
  for (const pattern of SENSITIVE_VALUE_PATTERNS) {
    pattern.lastIndex = 0;
    result = result.replace(pattern, REDACTED_VALUE);
  }
  return result;
}

export function redactSensitiveData<T>(value: T, seen = new WeakSet<object>()): T {
  if (typeof value === "string") {
    return redactString(value) as T;
  }

  if (value === null || typeof value !== "object") {
    return value;
  }

  if (value instanceof Date) {
    return value;
  }

  if (value instanceof Error) {
    const redactedError: Record<string, unknown> = {
      name: value.name,
      message: redactString(value.message),
    };
    if ("code" in value && typeof value.code === "string") {
      redactedError.code = value.code;
    }
    if ("status" in value && typeof value.status === "number") {
      redactedError.status = value.status;
    }
    return redactedError as T;
  }

  if (seen.has(value)) {
    return "[Circular]" as T;
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item, seen)) as T;
  }

  const output: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (isSensitiveKey(key)) {
      output[key] = entry === null || typeof entry === "boolean" ? entry : REDACTED_VALUE;
    } else {
      output[key] = redactSensitiveData(entry, seen);
    }
  }
  return output as T;
}
