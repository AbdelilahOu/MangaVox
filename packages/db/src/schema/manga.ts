import { defineRelationsPart, sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { user } from "./auth";

export const READING_DIRECTIONS = ["rtl", "ltr"] as const;
export type ReadingDirection = (typeof READING_DIRECTIONS)[number];

export const CHAPTER_STATUSES = ["uploading", "queued", "parsing", "parsed", "failed"] as const;
export type ChapterStatus = (typeof CHAPTER_STATUSES)[number];

export const CHAPTER_AUDIO_STATUSES = ["idle", "queued", "generating", "ready", "failed"] as const;
export type ChapterAudioStatus = (typeof CHAPTER_AUDIO_STATUSES)[number];

export const PAGE_STATUSES = ["pending", "uploaded", "parsing", "parsed", "failed"] as const;
export type PageStatus = (typeof PAGE_STATUSES)[number];

export const volume = sqliteTable(
  "volume",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    readingDirection: text("reading_direction", { enum: READING_DIRECTIONS })
      .default("rtl")
      .notNull(),
    coverPageId: text("cover_page_id"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("volume_userId_idx").on(table.userId)],
);

export const chapter = sqliteTable(
  "chapter",
  {
    id: text("id").primaryKey(),
    volumeId: text("volume_id")
      .notNull()
      .references(() => volume.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    chapterNumber: integer("chapter_number").notNull(),
    status: text("status", { enum: CHAPTER_STATUSES }).default("uploading").notNull(),
    pageCount: integer("page_count").default(0).notNull(),
    errorMessage: text("error_message"),
    workflowInstanceId: text("workflow_instance_id"),
    audioStatus: text("audio_status", { enum: CHAPTER_AUDIO_STATUSES }).default("idle").notNull(),
    audioWorkflowInstanceId: text("audio_workflow_instance_id"),
    audioErrorMessage: text("audio_error_message"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    index("chapter_volumeId_idx").on(table.volumeId),
    index("chapter_userId_idx").on(table.userId),
    uniqueIndex("chapter_volumeId_chapterNumber_uidx").on(table.volumeId, table.chapterNumber),
  ],
);

export const page = sqliteTable(
  "page",
  {
    id: text("id").primaryKey(),
    chapterId: text("chapter_id")
      .notNull()
      .references(() => chapter.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    pageNumber: integer("page_number").notNull(),
    r2Key: text("r2_key").notNull(),
    width: integer("width"),
    height: integer("height"),
    byteSize: integer("byte_size"),
    status: text("status", { enum: PAGE_STATUSES }).default("pending").notNull(),
    errorMessage: text("error_message"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    index("page_chapterId_idx").on(table.chapterId),
    index("page_userId_idx").on(table.userId),
    uniqueIndex("page_chapterId_pageNumber_uidx").on(table.chapterId, table.pageNumber),
  ],
);

export const panel = sqliteTable(
  "panel",
  {
    id: text("id").primaryKey(),
    pageId: text("page_id")
      .notNull()
      .references(() => page.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    orderIndex: integer("order_index").notNull(),
    boxX: integer("box_x").notNull(),
    boxY: integer("box_y").notNull(),
    boxW: integer("box_w").notNull(),
    boxH: integer("box_h").notNull(),
  },
  (table) => [
    index("panel_pageId_idx").on(table.pageId),
    index("panel_userId_idx").on(table.userId),
    uniqueIndex("panel_pageId_orderIndex_uidx").on(table.pageId, table.orderIndex),
  ],
);

export const character = sqliteTable(
  "character",
  {
    id: text("id").primaryKey(),
    volumeId: text("volume_id")
      .notNull()
      .references(() => volume.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    voiceId: text("voice_id"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    index("character_volumeId_idx").on(table.volumeId),
    index("character_userId_idx").on(table.userId),
    uniqueIndex("character_volumeId_name_uidx").on(table.volumeId, table.name),
  ],
);

export const speechBubble = sqliteTable(
  "speech_bubble",
  {
    id: text("id").primaryKey(),
    panelId: text("panel_id")
      .notNull()
      .references(() => panel.id, { onDelete: "cascade" }),
    pageId: text("page_id")
      .notNull()
      .references(() => page.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    characterId: text("character_id").references(() => character.id, {
      onDelete: "set null",
    }),
    orderIndex: integer("order_index").notNull(),
    boxX: integer("box_x").notNull(),
    boxY: integer("box_y").notNull(),
    boxW: integer("box_w").notNull(),
    boxH: integer("box_h").notNull(),
    text: text("text").notNull(),
    speakerName: text("speaker_name"),
    emotion: text("emotion"),
    isNarration: integer("is_narration", { mode: "boolean" }).default(false).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    index("speech_bubble_panelId_idx").on(table.panelId),
    index("speech_bubble_pageId_idx").on(table.pageId),
    index("speech_bubble_userId_idx").on(table.userId),
    index("speech_bubble_characterId_idx").on(table.characterId),
  ],
);

export const mangaRelations = defineRelationsPart(
  { user, volume, chapter, page, panel, character, speechBubble },
  (r) => ({
    volume: {
      user: r.one.user({
        from: r.volume.userId,
        to: r.user.id,
      }),
      chapters: r.many.chapter({
        from: r.volume.id,
        to: r.chapter.volumeId,
      }),
      characters: r.many.character({
        from: r.volume.id,
        to: r.character.volumeId,
      }),
    },
    chapter: {
      volume: r.one.volume({
        from: r.chapter.volumeId,
        to: r.volume.id,
      }),
      user: r.one.user({
        from: r.chapter.userId,
        to: r.user.id,
      }),
      pages: r.many.page({
        from: r.chapter.id,
        to: r.page.chapterId,
      }),
    },
    page: {
      chapter: r.one.chapter({
        from: r.page.chapterId,
        to: r.chapter.id,
      }),
      user: r.one.user({
        from: r.page.userId,
        to: r.user.id,
      }),
      panels: r.many.panel({
        from: r.page.id,
        to: r.panel.pageId,
      }),
      speechBubbles: r.many.speechBubble({
        from: r.page.id,
        to: r.speechBubble.pageId,
      }),
    },
    panel: {
      page: r.one.page({
        from: r.panel.pageId,
        to: r.page.id,
      }),
      user: r.one.user({
        from: r.panel.userId,
        to: r.user.id,
      }),
      speechBubbles: r.many.speechBubble({
        from: r.panel.id,
        to: r.speechBubble.panelId,
      }),
    },
    character: {
      volume: r.one.volume({
        from: r.character.volumeId,
        to: r.volume.id,
      }),
      user: r.one.user({
        from: r.character.userId,
        to: r.user.id,
      }),
      speechBubbles: r.many.speechBubble({
        from: r.character.id,
        to: r.speechBubble.characterId,
      }),
    },
    speechBubble: {
      panel: r.one.panel({
        from: r.speechBubble.panelId,
        to: r.panel.id,
      }),
      page: r.one.page({
        from: r.speechBubble.pageId,
        to: r.page.id,
      }),
      user: r.one.user({
        from: r.speechBubble.userId,
        to: r.user.id,
      }),
      character: r.one.character({
        from: r.speechBubble.characterId,
        to: r.character.id,
      }),
    },
  }),
);
