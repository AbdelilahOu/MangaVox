import {
  WEBP_CONTENT_TYPE,
  parseOptionalPositiveIntHeader,
} from "@MangaVox/api/modules/volumes/volumes.schemas";
import { getPageMedia, uploadPageMedia } from "@MangaVox/api/modules/volumes/volumes.service";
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
    case "PAYLOAD_TOO_LARGE":
      return 413;
    case "UNSUPPORTED_MEDIA_TYPE":
      return 415;
    default:
      return 500;
  }
}

function handleMediaError(c: HonoContext<EvlogVariables>, error: unknown) {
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

export function registerMediaRoutes(app: Hono<EvlogVariables>): void {
  app.put("/api/media/pages/:pageId", async (c) => {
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

    const pageId = c.req.param("pageId");
    const contentType = c.req.header("content-type");
    const width = parseOptionalPositiveIntHeader(c.req.header("x-page-width"));
    const height = parseOptionalPositiveIntHeader(c.req.header("x-page-height"));
    const bytes = new Uint8Array(await c.req.arrayBuffer());

    try {
      const updatedPage = await uploadPageMedia(
        {
          db: context.db,
          userId: context.session.user.id,
          mediaStorage: context.mediaStorage,
        },
        {
          pageId,
          contentType,
          bytes,
          width,
          height,
        },
      );

      return c.json({ page: updatedPage }, 200);
    } catch (error) {
      return handleMediaError(c, error);
    }
  });

  app.get("/api/media/pages/:pageId", async (c) => {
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

    const pageId = c.req.param("pageId");

    try {
      const { object } = await getPageMedia(
        {
          db: context.db,
          userId: context.session.user.id,
          mediaStorage: context.mediaStorage,
        },
        { pageId },
      );

      const headers = new Headers();
      headers.set("Content-Type", object.contentType || WEBP_CONTENT_TYPE);
      headers.set("Cache-Control", "private, max-age=3600");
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
      return handleMediaError(c, error);
    }
  });
}
