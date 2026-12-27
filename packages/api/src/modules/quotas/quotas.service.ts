import type { Database } from "@MangaVox/db";
import { userQuota } from "@MangaVox/db/schema/audio";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";

import {
  DEFAULT_MONTHLY_CHAR_LIMIT,
  DEFAULT_MONTHLY_PAGE_LIMIT,
  type UserQuotaSummary,
} from "./quotas.schemas";

export type UserQuotaRecord = {
  userId: string;
  monthlyCharLimit: number;
  monthlyCharUsed: number;
  monthlyPageLimit: number;
  monthlyPageUsed: number;
  periodStart: Date;
  byokElevenLabsKeyEncrypted: string | null;
  updatedAt: Date;
};

export interface QuotasRepository {
  findByUserId(userId: string): Promise<UserQuotaRecord | null>;
  insert(record: Omit<UserQuotaRecord, "updatedAt">): Promise<UserQuotaRecord>;
  update(
    userId: string,
    patch: Partial<Pick<UserQuotaRecord, "monthlyCharUsed" | "monthlyPageUsed" | "periodStart">>,
  ): Promise<UserQuotaRecord | null>;
}

export type QuotasServiceContext = {
  db: Database;
  userId: string;
  repo?: QuotasRepository;
  now?: () => Date;
};

export function getUtcMonthStart(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1, 0, 0, 0, 0));
}

export function getNextUtcMonthStart(periodStart: Date): Date {
  return new Date(
    Date.UTC(periodStart.getUTCFullYear(), periodStart.getUTCMonth() + 1, 1, 0, 0, 0, 0),
  );
}

export function shouldRolloverQuotaPeriod(periodStart: Date, now: Date): boolean {
  const currentMonthStart = getUtcMonthStart(now);
  const recordMonthStart = getUtcMonthStart(periodStart);
  return currentMonthStart.getTime() > recordMonthStart.getTime();
}

export function formatUserQuotaSummary(record: UserQuotaRecord): UserQuotaSummary {
  const periodStart = getUtcMonthStart(record.periodStart);
  return {
    userId: record.userId,
    monthlyCharLimit: record.monthlyCharLimit,
    monthlyCharUsed: record.monthlyCharUsed,
    monthlyCharRemaining: Math.max(0, record.monthlyCharLimit - record.monthlyCharUsed),
    monthlyPageLimit: record.monthlyPageLimit,
    monthlyPageUsed: record.monthlyPageUsed,
    monthlyPageRemaining: Math.max(0, record.monthlyPageLimit - record.monthlyPageUsed),
    periodStart,
    nextResetAt: getNextUtcMonthStart(periodStart),
    hasByokKey: Boolean(record.byokElevenLabsKeyEncrypted),
  };
}

export function createDrizzleQuotasRepository(db: Database): QuotasRepository {
  return {
    async findByUserId(userId) {
      const rows = await db
        .select({
          userId: userQuota.userId,
          monthlyCharLimit: userQuota.monthlyCharLimit,
          monthlyCharUsed: userQuota.monthlyCharUsed,
          monthlyPageLimit: userQuota.monthlyPageLimit,
          monthlyPageUsed: userQuota.monthlyPageUsed,
          periodStart: userQuota.periodStart,
          byokElevenLabsKeyEncrypted: userQuota.byokElevenLabsKeyEncrypted,
          updatedAt: userQuota.updatedAt,
        })
        .from(userQuota)
        .where(eq(userQuota.userId, userId))
        .limit(1);
      return rows[0] ?? null;
    },

    async insert(record) {
      await db
        .insert(userQuota)
        .values({
          userId: record.userId,
          monthlyCharLimit: record.monthlyCharLimit,
          monthlyCharUsed: record.monthlyCharUsed,
          monthlyPageLimit: record.monthlyPageLimit,
          monthlyPageUsed: record.monthlyPageUsed,
          periodStart: record.periodStart,
          byokElevenLabsKeyEncrypted: record.byokElevenLabsKeyEncrypted,
        })
        .onConflictDoNothing({ target: userQuota.userId });

      const created = await this.findByUserId(record.userId);
      if (!created) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "Failed to initialize user quota",
        });
      }
      return created;
    },

    async update(userId, patch) {
      await db.update(userQuota).set(patch).where(eq(userQuota.userId, userId));
      return this.findByUserId(userId);
    },
  };
}

function getRepo(ctx: QuotasServiceContext): QuotasRepository {
  return ctx.repo ?? createDrizzleQuotasRepository(ctx.db);
}

function assertNonNegativeInteger(value: number, fieldName: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new ORPCError("BAD_REQUEST", {
      message: `${fieldName} must be a non-negative integer`,
    });
  }
}

async function ensureCurrentQuotaRecord(ctx: QuotasServiceContext): Promise<UserQuotaRecord> {
  const repo = getRepo(ctx);
  const now = (ctx.now ?? (() => new Date()))();
  const currentMonthStart = getUtcMonthStart(now);

  const existing = await repo.findByUserId(ctx.userId);
  if (!existing) {
    return repo.insert({
      userId: ctx.userId,
      monthlyCharLimit: DEFAULT_MONTHLY_CHAR_LIMIT,
      monthlyCharUsed: 0,
      monthlyPageLimit: DEFAULT_MONTHLY_PAGE_LIMIT,
      monthlyPageUsed: 0,
      periodStart: currentMonthStart,
      byokElevenLabsKeyEncrypted: null,
    });
  }

  if (shouldRolloverQuotaPeriod(existing.periodStart, now)) {
    const rolled = await repo.update(ctx.userId, {
      monthlyCharUsed: 0,
      monthlyPageUsed: 0,
      periodStart: currentMonthStart,
    });
    if (!rolled) {
      throw new ORPCError("INTERNAL_SERVER_ERROR", {
        message: "Failed to reset monthly user quota",
      });
    }
    return rolled;
  }

  return existing;
}

export async function getOrCreateUserQuota(ctx: QuotasServiceContext): Promise<UserQuotaSummary> {
  const record = await ensureCurrentQuotaRecord(ctx);
  return formatUserQuotaSummary(record);
}

export async function checkTtsQuota(
  ctx: QuotasServiceContext,
  charsNeeded: number,
): Promise<UserQuotaSummary> {
  assertNonNegativeInteger(charsNeeded, "charsNeeded");
  const record = await ensureCurrentQuotaRecord(ctx);

  if (record.monthlyCharUsed + charsNeeded > record.monthlyCharLimit) {
    const remaining = Math.max(0, record.monthlyCharLimit - record.monthlyCharUsed);
    throw new ORPCError("TOO_MANY_REQUESTS", {
      message: `Monthly TTS character quota exceeded: requested ${charsNeeded} characters, ${remaining} remaining of ${record.monthlyCharLimit}`,
    });
  }

  return formatUserQuotaSummary(record);
}

export async function consumeTtsChars(
  ctx: QuotasServiceContext,
  chars: number,
): Promise<UserQuotaSummary> {
  assertNonNegativeInteger(chars, "chars");
  const record = await ensureCurrentQuotaRecord(ctx);

  if (record.monthlyCharUsed + chars > record.monthlyCharLimit) {
    const remaining = Math.max(0, record.monthlyCharLimit - record.monthlyCharUsed);
    throw new ORPCError("TOO_MANY_REQUESTS", {
      message: `Monthly TTS character quota exceeded: requested ${chars} characters, ${remaining} remaining of ${record.monthlyCharLimit}`,
    });
  }

  if (chars === 0) {
    return formatUserQuotaSummary(record);
  }

  const repo = getRepo(ctx);
  const updated = await repo.update(ctx.userId, {
    monthlyCharUsed: record.monthlyCharUsed + chars,
  });
  if (!updated) {
    throw new ORPCError("INTERNAL_SERVER_ERROR", {
      message: "Failed to update TTS character usage",
    });
  }

  return formatUserQuotaSummary(updated);
}

export async function consumeParsedPages(
  ctx: QuotasServiceContext,
  pages: number,
): Promise<UserQuotaSummary> {
  assertNonNegativeInteger(pages, "pages");
  const record = await ensureCurrentQuotaRecord(ctx);

  if (record.monthlyPageUsed + pages > record.monthlyPageLimit) {
    const remaining = Math.max(0, record.monthlyPageLimit - record.monthlyPageUsed);
    throw new ORPCError("TOO_MANY_REQUESTS", {
      message: `Monthly parsed page quota exceeded: requested ${pages} pages, ${remaining} remaining of ${record.monthlyPageLimit}`,
    });
  }

  if (pages === 0) {
    return formatUserQuotaSummary(record);
  }

  const repo = getRepo(ctx);
  const updated = await repo.update(ctx.userId, {
    monthlyPageUsed: record.monthlyPageUsed + pages,
  });
  if (!updated) {
    throw new ORPCError("INTERNAL_SERVER_ERROR", {
      message: "Failed to update parsed page usage",
    });
  }

  return formatUserQuotaSummary(updated);
}
