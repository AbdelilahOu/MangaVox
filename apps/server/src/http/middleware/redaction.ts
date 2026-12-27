import {
  EVLOG_REDACT_PATHS,
  REDACTED_VALUE,
  SENSITIVE_VALUE_PATTERNS,
  redactSensitiveData,
  redactString,
} from "@MangaVox/api/security/redaction";
import type { EvlogHonoOptions } from "evlog/hono";

export const EVLOG_REDACT_CONFIG: NonNullable<EvlogHonoOptions["redact"]> = {
  builtins: [
    "creditCard",
    "email",
    "ipv4",
    "phone",
    "jwt",
    "bearer",
    "apiKeys",
    "privateKey",
    "urlPassword",
    "iban",
    "secrets",
  ],
  paths: EVLOG_REDACT_PATHS,
  patterns: [...SENSITIVE_VALUE_PATTERNS],
  replacement: REDACTED_VALUE,
};

export { REDACTED_VALUE, redactSensitiveData, redactString };
