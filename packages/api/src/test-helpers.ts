import type { Session } from "@MangaVox/auth";
import type { Database } from "@MangaVox/db";
import {
  createRouterClient,
  type AnyRouter,
  type InferRouterInitialContext,
  type RouterClient,
} from "@orpc/server";

import type { Context } from "./context";
import { appRouter, type AppRouterClient } from "./routers/index";

const DEFAULT_TIMESTAMP = new Date("2026-01-01T00:00:00.000Z");
const DEFAULT_EXPIRES_AT = new Date("2027-01-01T00:00:00.000Z");

export type TestSessionOverrides = {
  user?: Partial<Session["user"]>;
  session?: Partial<Session["session"]>;
};

export function createTestSession(overrides: TestSessionOverrides = {}): Session {
  const userId = overrides.user?.id ?? "test-user-1";
  const email = overrides.user?.email ?? `${userId}@example.test`;

  return {
    user: {
      id: userId,
      name: "Test Reader",
      email,
      emailVerified: true,
      image: null,
      createdAt: DEFAULT_TIMESTAMP,
      updatedAt: DEFAULT_TIMESTAMP,
      ...overrides.user,
    },
    session: {
      id: `test-session-${userId}`,
      userId,
      token: `test-token-${userId}`,
      expiresAt: DEFAULT_EXPIRES_AT,
      createdAt: DEFAULT_TIMESTAMP,
      updatedAt: DEFAULT_TIMESTAMP,
      ipAddress: null,
      userAgent: "mangavox-test-harness",
      ...overrides.session,
    },
  };
}

export function createTestDb(overrides: Partial<Database> = {}): Database {
  return overrides as Database;
}

export type TestContextOptions = {
  session?: Session | null;
  db?: Database;
};

export function createTestContext(options: TestContextOptions = {}): Context {
  return {
    session: options.session ?? null,
    db: options.db ?? createTestDb(),
  };
}

export function createTestRouterClient<TRouter extends AnyRouter>(
  router: TRouter,
  options: TestContextOptions = {},
): RouterClient<TRouter> {
  return createRouterClient(router, {
    context: createTestContext(options) as InferRouterInitialContext<TRouter>,
  });
}

export function createAppRouterClient(options: TestContextOptions = {}): AppRouterClient {
  return createTestRouterClient(appRouter, options);
}

export type OwnershipTestClientsOptions = {
  db?: Database;
  ownerId?: string;
  otherUserId?: string;
};

export function createOwnershipTestClients<TRouter extends AnyRouter>(
  router: TRouter,
  options: OwnershipTestClientsOptions = {},
) {
  const db = options.db ?? createTestDb();
  const ownerId = options.ownerId ?? "test-user-1";
  const otherUserId = options.otherUserId ?? "test-user-2";
  const ownerSession = createTestSession({ user: { id: ownerId } });
  const otherUserSession = createTestSession({ user: { id: otherUserId } });

  return {
    db,
    ownerSession,
    otherUserSession,
    anonymous: createTestRouterClient(router, { session: null, db }),
    owner: createTestRouterClient(router, { session: ownerSession, db }),
    otherUser: createTestRouterClient(router, { session: otherUserSession, db }),
  };
}
