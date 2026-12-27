import {
  AUDIO_MPEG_CONTENT_TYPE,
  TIMING_JSON_CONTENT_TYPE,
} from "@MangaVox/api/modules/tts/tts.schemas";
import { getAudioAssetMedia, getAudioAssetTiming } from "@MangaVox/api/modules/tts/tts.service";
import { ORPCError } from "@orpc/server";
import type { EvlogVariables } from "evlog/hono";
import type { Context as HonoContext, Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

import { createRequestContext } from "../../adapters";

function mapOrpcCodeToHttpStatus(code: string): ContentfulStatusCode {
  switch (code) {
    case "UNAUTHORIZED":
      return 401;
    case "FORBIDDEN":
      return 403;
    case "NOT_FOUND":
      return 404;
    case "BAD_REQUEST":
      return 400;
    case "CONFLICT":
      return 409;
    case "TOO_MANY_REQUESTS":
      return 429;
    default:
      return 500;
  }
}

function handleAudioError(c: HonoContext<EvlogVariables>, error: unknown) {
  if (error instanceof ORPCError) {
    const status = mapOrpcCodeToHttpStatus(error.code);
    return c.json(
      {
        error: error.code,
        message: error.message,
      },
      status,
    );
  }
  throw error;
}

export function registerAudioRoutes(app: Hono<EvlogVariables>): void {
  app.get("/api/media/audio/:audioAssetId", async (c) => {
    const context = await createRequestContext(c.req.raw);
    if (!context.session?.user) {
      return c.json(
        {
          error: "UNAUTHORIZED",
          message: "Authentication required.",
        },
        401,
      );
    }

    const audioAssetId = c.req.param("audioAssetId");

    try {
      const { object } = await getAudioAssetMedia(
        {
          db: context.db,
          userId: context.session.user.id,
          mediaStorage: context.mediaStorage,
        },
        { audioAssetId },
      );

      const headers = new Headers();
      headers.set("Content-Type", object.contentType || AUDIO_MPEG_CONTENT_TYPE);
      headers.set("Cache-Control", "private, max-age=86400");
      headers.set("X-Content-Type-Options", "nosniff");
      headers.set("Content-Length", String(object.size));
      if (object.etag) {
        headers.set("ETag", object.etag);
      }

      const body = object.body instanceof Uint8Array ? new Uint8Array(object.body) : object.body;

      return c.newResponse(body, {
        status: 200,
        headers,
      });
    } catch (error) {
      return handleAudioError(c, error);
    }
  });

  app.get("/api/media/audio/:audioAssetId/timing", async (c) => {
    const context = await createRequestContext(c.req.raw);
    if (!context.session?.user) {
      return c.json(
        {
          error: "UNAUTHORIZED",
          message: "Authentication required.",
        },
        401,
      );
    }

    const audioAssetId = c.req.param("audioAssetId");

    try {
      const { object } = await getAudioAssetTiming(
        {
          db: context.db,
          userId: context.session.user.id,
          mediaStorage: context.mediaStorage,
        },
        { audioAssetId },
      );

      const headers = new Headers();
      headers.set("Content-Type", object.contentType || TIMING_JSON_CONTENT_TYPE);
      headers.set("Cache-Control", "private, max-age=86400");
      headers.set("X-Content-Type-Options", "nosniff");
      headers.set("Content-Length", String(object.size));
      if (object.etag) {
        headers.set("ETag", object.etag);
      }

      const body = object.body instanceof Uint8Array ? new Uint8Array(object.body) : object.body;

      return c.newResponse(body, {
        status: 200,
        headers,
      });
    } catch (error) {
      return handleAudioError(c, error);
    }
  });
}
