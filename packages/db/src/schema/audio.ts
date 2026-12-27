import { defineRelationsPart, sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { user } from "./auth";
import { chapter, page, speechBubble } from "./manga";

export const BUBBLE_AUDIO_STATUSES = ["pending", "ready", "failed"] as const;
export type BubbleAudioStatus = (typeof BUBBLE_AUDIO_STATUSES)[number];

export const audioAsset = sqliteTable(
  "audio_asset",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    contentHash: text("content_hash").notNull(),
    voiceId: text("voice_id").notNull(),
    modelId: text("model_id").notNull(),
    emotion: text("emotion").default("").notNull(),
    audioR2Key: text("audio_r2_key").notNull(),
    timingR2Key: text("timing_r2_key").notNull(),
    durationMs: integer("duration_ms").notNull(),
    charCount: integer("char_count").notNull(),
    byteSize: integer("byte_size").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    index("audio_asset_userId_idx").on(table.userId),
    uniqueIndex("audio_asset_userId_contentHash_uidx").on(table.userId, table.contentHash),
  ],
);

export const bubbleAudio = sqliteTable(
  "bubble_audio",
  {
    id: text("id").primaryKey(),
    speechBubbleId: text("speech_bubble_id")
      .notNull()
      .references(() => speechBubble.id, { onDelete: "cascade" }),
    chapterId: text("chapter_id")
      .notNull()
      .references(() => chapter.id, { onDelete: "cascade" }),
    pageId: text("page_id")
      .notNull()
      .references(() => page.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    audioAssetId: text("audio_asset_id").references(() => audioAsset.id, {
      onDelete: "set null",
    }),
    status: text("status", { enum: BUBBLE_AUDIO_STATUSES }).default("pending").notNull(),
    errorMessage: text("error_message"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("bubble_audio_speechBubbleId_uidx").on(table.speechBubbleId),
    index("bubble_audio_chapterId_idx").on(table.chapterId),
    index("bubble_audio_pageId_idx").on(table.pageId),
    index("bubble_audio_userId_idx").on(table.userId),
    index("bubble_audio_audioAssetId_idx").on(table.audioAssetId),
  ],
);

export const userQuota = sqliteTable("user_quota", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  monthlyCharLimit: integer("monthly_char_limit").notNull(),
  monthlyCharUsed: integer("monthly_char_used").default(0).notNull(),
  monthlyPageLimit: integer("monthly_page_limit").notNull(),
  monthlyPageUsed: integer("monthly_page_used").default(0).notNull(),
  periodStart: integer("period_start", { mode: "timestamp_ms" }).notNull(),
  byokElevenLabsKeyEncrypted: text("byok_elevenlabs_key_encrypted"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
});

export const audioRelations = defineRelationsPart(
  { user, chapter, page, speechBubble, audioAsset, bubbleAudio, userQuota },
  (r) => ({
    audioAsset: {
      user: r.one.user({
        from: r.audioAsset.userId,
        to: r.user.id,
      }),
      bubbleAudios: r.many.bubbleAudio({
        from: r.audioAsset.id,
        to: r.bubbleAudio.audioAssetId,
      }),
    },
    bubbleAudio: {
      speechBubble: r.one.speechBubble({
        from: r.bubbleAudio.speechBubbleId,
        to: r.speechBubble.id,
      }),
      chapter: r.one.chapter({
        from: r.bubbleAudio.chapterId,
        to: r.chapter.id,
      }),
      page: r.one.page({
        from: r.bubbleAudio.pageId,
        to: r.page.id,
      }),
      user: r.one.user({
        from: r.bubbleAudio.userId,
        to: r.user.id,
      }),
      audioAsset: r.one.audioAsset({
        from: r.bubbleAudio.audioAssetId,
        to: r.audioAsset.id,
      }),
    },
    userQuota: {
      user: r.one.user({
        from: r.userQuota.userId,
        to: r.user.id,
      }),
    },
  }),
);
