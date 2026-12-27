import { createRouterClient, ORPCError } from "@orpc/server";
import { describe, expect, it } from "vite-plus/test";

import type { Context } from "../../context";
import { createTestDb, createTestSession } from "../../test-helpers";
import { createQuotasRouter } from "./quotas.router";
import { DEFAULT_MONTHLY_CHAR_LIMIT, DEFAULT_MONTHLY_PAGE_LIMIT } from "./quotas.schemas";
import {
  checkTtsQuota,
  consumeParsedPages,
  consumeTtsChars,
  getOrCreateUserQuota,
  type QuotasRepository,
  type UserQuotaRecord,
} from "./quotas.service";

function createInMemoryQuotasRepository(initial: UserQuotaRecord[] = []): {
  records: Map<string, UserQuotaRecord>;
  repo: QuotasRepository;
} {
  const records = new Map<string, UserQuotaRecord>();
  for (const item of initial) {
    records.set(item.userId, { ...item });
  }

  const repo: QuotasRepository = {
    async findByUserId(userId) {
      const found = records.get(userId);
      return found ? { ...found } : null;
    },
    async insert(record) {
      const existing = records.get(record.userId);
      if (existing) {
        return { ...existing };
      }
      const created: UserQuotaRecord = {
        ...record,
        updatedAt: new Date(record.periodStart.getTime()),
      };
      records.set(record.userId, created);
      return { ...created };
    },
    async update(userId, patch) {
      const existing = records.get(userId);
      if (!existing) {
        return null;
      }
      const updated: UserQuotaRecord = {
        ...existing,
        ...patch,
        updatedAt: new Date(),
      };
      records.set(userId, updated);
      return { ...updated };
    },
  };

  return { records, repo };
}

function createQuotaRouterClients(repo: QuotasRepository, now: () => Date) {
  const router = createQuotasRouter({ getRepo: () => repo, now });
  const db = createTestDb();
  const makeClient = (session: Context["session"]) =>
    createRouterClient(router, {
      context: { session, db },
    });

  return {
    db,
    anonymous: makeClient(null),
    owner: makeClient(createTestSession({ user: { id: "test-user-1" } })),
    otherUser: makeClient(createTestSession({ user: { id: "test-user-2" } })),
  };
}

describe("quotas module", () => {
  it("rejects anonymous access to getMyQuota with UNAUTHORIZED", async () => {
    const { repo } = createInMemoryQuotasRepository();
    const clients = createQuotaRouterClients(repo, () => new Date("2026-04-15T10:00:00.000Z"));

    await expect(clients.anonymous.getMyQuota()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("initializes default monthly quotas on first access and isolates users", async () => {
    const { repo, records } = createInMemoryQuotasRepository();
    const now = () => new Date("2026-04-15T10:00:00.000Z");
    const clients = createQuotaRouterClients(repo, now);

    const ownerQuota = await clients.owner.getMyQuota();
    expect(ownerQuota).toEqual({
      userId: "test-user-1",
      monthlyCharLimit: DEFAULT_MONTHLY_CHAR_LIMIT,
      monthlyCharUsed: 0,
      monthlyCharRemaining: DEFAULT_MONTHLY_CHAR_LIMIT,
      monthlyPageLimit: DEFAULT_MONTHLY_PAGE_LIMIT,
      monthlyPageUsed: 0,
      monthlyPageRemaining: DEFAULT_MONTHLY_PAGE_LIMIT,
      periodStart: new Date("2026-04-01T00:00:00.000Z"),
      nextResetAt: new Date("2026-05-01T00:00:00.000Z"),
      hasByokKey: false,
    });

    await consumeTtsChars({ db: clients.db, userId: "test-user-1", repo, now }, 12_500);

    const otherQuota = await clients.otherUser.getMyQuota();
    expect(otherQuota.userId).toBe("test-user-2");
    expect(otherQuota.monthlyCharUsed).toBe(0);
    expect(otherQuota.monthlyCharRemaining).toBe(DEFAULT_MONTHLY_CHAR_LIMIT);
    expect(records.size).toBe(2);
  });

  it("enforces TTS character quota checks and consumption limits", async () => {
    const { repo } = createInMemoryQuotasRepository([
      {
        userId: "test-user-1",
        monthlyCharLimit: 1_000,
        monthlyCharUsed: 200,
        monthlyPageLimit: 10,
        monthlyPageUsed: 0,
        periodStart: new Date("2026-04-01T00:00:00.000Z"),
        byokElevenLabsKeyEncrypted: "enc_fake_key",
        updatedAt: new Date("2026-04-01T00:00:00.000Z"),
      },
    ]);
    const db = createTestDb();
    const now = () => new Date("2026-04-10T12:00:00.000Z");
    const ctx = { db, userId: "test-user-1", repo, now };

    const checked = await checkTtsQuota(ctx, 800);
    expect(checked.monthlyCharRemaining).toBe(800);
    expect(checked.hasByokKey).toBe(true);
    expect("byokElevenLabsKeyEncrypted" in checked).toBe(false);

    await expect(checkTtsQuota(ctx, 801)).rejects.toBeInstanceOf(ORPCError);
    await expect(checkTtsQuota(ctx, 801)).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });

    const consumed = await consumeTtsChars(ctx, 800);
    expect(consumed.monthlyCharUsed).toBe(1_000);
    expect(consumed.monthlyCharRemaining).toBe(0);

    await expect(consumeTtsChars(ctx, 1)).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });

    // Zero consumption is a valid no-op even at the limit
    const zeroCheck = await consumeTtsChars(ctx, 0);
    expect(zeroCheck.monthlyCharUsed).toBe(1_000);

    await expect(consumeTtsChars(ctx, -5)).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
  });

  it("enforces parsed page quota consumption limits", async () => {
    const { repo } = createInMemoryQuotasRepository([
      {
        userId: "test-user-1",
        monthlyCharLimit: DEFAULT_MONTHLY_CHAR_LIMIT,
        monthlyCharUsed: 0,
        monthlyPageLimit: 5,
        monthlyPageUsed: 3,
        periodStart: new Date("2026-04-01T00:00:00.000Z"),
        byokElevenLabsKeyEncrypted: null,
        updatedAt: new Date("2026-04-01T00:00:00.000Z"),
      },
    ]);
    const db = createTestDb();
    const now = () => new Date("2026-04-10T12:00:00.000Z");
    const ctx = { db, userId: "test-user-1", repo, now };

    const afterTwo = await consumeParsedPages(ctx, 2);
    expect(afterTwo.monthlyPageUsed).toBe(5);
    expect(afterTwo.monthlyPageRemaining).toBe(0);

    await expect(consumeParsedPages(ctx, 1)).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
  });

  it("resets monthly counters on UTC month rollover including year boundary", async () => {
    const { repo } = createInMemoryQuotasRepository([
      {
        userId: "test-user-1",
        monthlyCharLimit: 1_000,
        monthlyCharUsed: 1_000,
        monthlyPageLimit: 10,
        monthlyPageUsed: 10,
        periodStart: new Date("2026-12-01T00:00:00.000Z"),
        byokElevenLabsKeyEncrypted: null,
        updatedAt: new Date("2026-12-28T23:59:59.000Z"),
      },
    ]);
    const db = createTestDb();
    let currentTime = new Date("2026-12-31T23:59:59.000Z");
    const ctx = { db, userId: "test-user-1", repo, now: () => currentTime };

    // Still December UTC -> blocked
    await expect(checkTtsQuota(ctx, 1)).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });

    // Rollover into January 2027 UTC -> counters reset
    currentTime = new Date("2027-01-01T00:00:00.000Z");
    const resetQuota = await getOrCreateUserQuota(ctx);
    expect(resetQuota.monthlyCharUsed).toBe(0);
    expect(resetQuota.monthlyCharRemaining).toBe(1_000);
    expect(resetQuota.monthlyPageUsed).toBe(0);
    expect(resetQuota.monthlyPageRemaining).toBe(10);
    expect(resetQuota.periodStart).toEqual(new Date("2027-01-01T00:00:00.000Z"));
    expect(resetQuota.nextResetAt).toEqual(new Date("2027-02-01T00:00:00.000Z"));

    const afterConsume = await consumeTtsChars(ctx, 250);
    expect(afterConsume.monthlyCharUsed).toBe(250);
    expect(afterConsume.monthlyCharRemaining).toBe(750);
  });
});
