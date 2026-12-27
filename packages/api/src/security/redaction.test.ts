import { describe, expect, it } from "vite-plus/test";

import {
  EVLOG_REDACT_PATHS,
  REDACTED_VALUE,
  isSensitiveKey,
  redactSensitiveData,
  redactString,
} from "./redaction";

describe("evlog redaction helpers", () => {
  it("redacts API keys, bearer tokens, auth cookies, and signed R2 URLs in strings", () => {
    const signedR2Url =
      "https://account-123.r2.cloudflarestorage.com/mangavox-media/vol-1/p1.webp?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAEXAMPLE&X-Amz-Signature=deadbeef1234";
    const elevenLabsKey = "sk_0123456789abcdef0123456789abcdef";
    const geminiKey = "AIzaSyD-ExampleFakeKey1234567890abcdef";
    const message = [
      `auth=Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig`,
      `cookie=__Secure-better-auth.session_token=secret-session-value; theme=dark`,
      `eleven=${elevenLabsKey}`,
      `gemini=${geminiKey}`,
      `url=${signedR2Url}`,
    ].join(" | ");

    const redacted = redactString(message);

    expect(redacted).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(redacted).not.toContain("secret-session-value");
    expect(redacted).not.toContain(elevenLabsKey);
    expect(redacted).not.toContain(geminiKey);
    expect(redacted).not.toContain("deadbeef1234");
    expect(redacted).not.toContain("AKIAEXAMPLE");
    expect(redacted).toContain(REDACTED_VALUE);
  });

  it("redacts nested secrets, headers, signed URLs, and user dialogue text in objects", () => {
    const payload = {
      requestId: "req-1",
      headers: {
        cookie: "better-auth.session_token=fake-session-token",
        authorization: "Bearer super-secret-jwt",
        "x-api-key": "test-api-key",
        "content-type": "application/json",
      },
      media: {
        signedUrl: "https://bucket.r2.cloudflarestorage.com/u1/p1.webp?X-Amz-Signature=abc",
        pageNumber: 3,
      },
      bubble: {
        id: "bubble-4",
        speaker: "Narrator",
        dialogueText: "Private manga dialogue line that must never appear in logs.",
        bubble_text: "Another private speech bubble.",
      },
    };

    const redacted = redactSensitiveData(payload);

    expect(redacted.requestId).toBe("req-1");
    expect(redacted.headers["content-type"]).toBe("application/json");
    expect(redacted.headers.cookie).toBe(REDACTED_VALUE);
    expect(redacted.headers.authorization).toBe(REDACTED_VALUE);
    expect(redacted.headers["x-api-key"]).toBe(REDACTED_VALUE);
    expect(redacted.media.signedUrl).toBe(REDACTED_VALUE);
    expect(redacted.media.pageNumber).toBe(3);
    expect(redacted.bubble.id).toBe("bubble-4");
    expect(redacted.bubble.dialogueText).toBe(REDACTED_VALUE);
    expect(redacted.bubble.bubble_text).toBe(REDACTED_VALUE);
  });

  it("redacts sensitive strings inside Error objects without leaking secrets", () => {
    const err = new Error(
      "Upload failed for https://acct.r2.cloudflarestorage.com/p.webp?X-Amz-Signature=secret999 with Bearer tok_12345",
    );

    const redacted = redactSensitiveData(err) as unknown as { name: string; message: string };

    expect(redacted.name).toBe("Error");
    expect(redacted.message).not.toContain("secret999");
    expect(redacted.message).not.toContain("tok_12345");
    expect(redacted.message).toContain(REDACTED_VALUE);
  });

  it("detects sensitive keys case-insensitively and exports evlog paths", () => {
    expect(isSensitiveKey("Authorization")).toBe(true);
    expect(isSensitiveKey("Set-Cookie")).toBe(true);
    expect(isSensitiveKey("ELEVENLABS_API_KEY")).toBe(true);
    expect(isSensitiveKey("dialogueText")).toBe(true);
    expect(isSensitiveKey("statusCode")).toBe(false);
    expect(EVLOG_REDACT_PATHS).toContain("**.dialogueText");
    expect(EVLOG_REDACT_PATHS).toContain("**.signedUrl");
  });
});
