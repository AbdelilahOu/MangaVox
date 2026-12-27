import { ORPCError } from "@orpc/server";
import { describe, expect, it } from "vite-plus/test";
import { z } from "zod";

import { protectedProcedure } from "../index";
import {
  createAppRouterClient,
  createOwnershipTestClients,
  createTestSession,
} from "../test-helpers";

describe("appRouter", () => {
  it("allows anonymous callers to invoke healthCheck", async () => {
    const client = createAppRouterClient({ session: null });

    await expect(client.healthCheck()).resolves.toBe("OK");
  });

  it("allows authenticated callers to invoke healthCheck", async () => {
    const session = createTestSession({ user: { id: "test-user-1" } });
    const client = createAppRouterClient({ session });

    await expect(client.healthCheck()).resolves.toBe("OK");
  });

  it("rejects anonymous callers on privateData with UNAUTHORIZED", async () => {
    const client = createAppRouterClient({ session: null });

    await expect(client.privateData()).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "UNAUTHORIZED",
    );
  });

  it("returns privateData for an authenticated user", async () => {
    const session = createTestSession({
      user: {
        id: "test-user-1",
        email: "reader-1@example.test",
        name: "Reader One",
      },
    });
    const client = createAppRouterClient({ session });

    const result = await client.privateData();

    expect(result.message).toBe("This is private");
    expect(result.user?.id).toBe("test-user-1");
    expect(result.user?.email).toBe("reader-1@example.test");
  });
});

describe("ownership isolation harness", () => {
  type VolumeRecord = {
    id: string;
    userId: string;
    title: string;
  };

  function createInMemoryVolumeRouter(records: VolumeRecord[]) {
    return {
      getVolume: protectedProcedure
        .input(z.object({ id: z.string() }).strict())
        .handler(({ context, input }) => {
          const volume = records.find((item) => item.id === input.id);
          if (!volume || volume.userId !== context.session.user.id) {
            throw new ORPCError("NOT_FOUND");
          }
          return volume;
        }),
      renameVolume: protectedProcedure
        .input(z.object({ id: z.string(), title: z.string().min(1) }).strict())
        .handler(({ context, input }) => {
          const volume = records.find((item) => item.id === input.id);
          if (!volume) {
            throw new ORPCError("NOT_FOUND");
          }
          if (volume.userId !== context.session.user.id) {
            throw new ORPCError("FORBIDDEN");
          }
          volume.title = input.title;
          return volume;
        }),
    };
  }

  it("prevents anonymous and second-user access to another user's resource", async () => {
    const records: VolumeRecord[] = [
      { id: "vol-1", userId: "test-user-1", title: "Private Volume 1" },
    ];
    const router = createInMemoryVolumeRouter(records);
    const { anonymous, owner, otherUser } = createOwnershipTestClients(router);

    await expect(anonymous.getVolume({ id: "vol-1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "UNAUTHORIZED",
    );

    await expect(owner.getVolume({ id: "vol-1" })).resolves.toMatchObject({
      id: "vol-1",
      userId: "test-user-1",
      title: "Private Volume 1",
    });

    await expect(otherUser.getVolume({ id: "vol-1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof ORPCError && err.code === "NOT_FOUND",
    );

    await expect(
      otherUser.renameVolume({ id: "vol-1", title: "Hijacked Title" }),
    ).rejects.toSatisfy((err: unknown) => err instanceof ORPCError && err.code === "FORBIDDEN");

    expect(records[0]?.title).toBe("Private Volume 1");
  });
});
