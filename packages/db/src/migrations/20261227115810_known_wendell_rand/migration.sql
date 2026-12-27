CREATE TABLE `account` (
	`id` text PRIMARY KEY,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_account_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL UNIQUE,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	CONSTRAINT `fk_session_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`email` text NOT NULL UNIQUE,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `chapter` (
	`id` text PRIMARY KEY,
	`volume_id` text NOT NULL,
	`user_id` text NOT NULL,
	`title` text NOT NULL,
	`chapter_number` integer NOT NULL,
	`status` text DEFAULT 'uploading' NOT NULL,
	`page_count` integer DEFAULT 0 NOT NULL,
	`error_message` text,
	`workflow_instance_id` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_chapter_volume_id_volume_id_fk` FOREIGN KEY (`volume_id`) REFERENCES `volume`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_chapter_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `character` (
	`id` text PRIMARY KEY,
	`volume_id` text NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`voice_id` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_character_volume_id_volume_id_fk` FOREIGN KEY (`volume_id`) REFERENCES `volume`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_character_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `page` (
	`id` text PRIMARY KEY,
	`chapter_id` text NOT NULL,
	`user_id` text NOT NULL,
	`page_number` integer NOT NULL,
	`r2_key` text NOT NULL,
	`width` integer,
	`height` integer,
	`byte_size` integer,
	`status` text DEFAULT 'pending' NOT NULL,
	`error_message` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_page_chapter_id_chapter_id_fk` FOREIGN KEY (`chapter_id`) REFERENCES `chapter`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_page_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `panel` (
	`id` text PRIMARY KEY,
	`page_id` text NOT NULL,
	`user_id` text NOT NULL,
	`order_index` integer NOT NULL,
	`box_x` integer NOT NULL,
	`box_y` integer NOT NULL,
	`box_w` integer NOT NULL,
	`box_h` integer NOT NULL,
	CONSTRAINT `fk_panel_page_id_page_id_fk` FOREIGN KEY (`page_id`) REFERENCES `page`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_panel_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `speech_bubble` (
	`id` text PRIMARY KEY,
	`panel_id` text NOT NULL,
	`page_id` text NOT NULL,
	`user_id` text NOT NULL,
	`character_id` text,
	`order_index` integer NOT NULL,
	`box_x` integer NOT NULL,
	`box_y` integer NOT NULL,
	`box_w` integer NOT NULL,
	`box_h` integer NOT NULL,
	`text` text NOT NULL,
	`speaker_name` text,
	`emotion` text,
	`is_narration` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_speech_bubble_panel_id_panel_id_fk` FOREIGN KEY (`panel_id`) REFERENCES `panel`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_speech_bubble_page_id_page_id_fk` FOREIGN KEY (`page_id`) REFERENCES `page`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_speech_bubble_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_speech_bubble_character_id_character_id_fk` FOREIGN KEY (`character_id`) REFERENCES `character`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `volume` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`title` text NOT NULL,
	`reading_direction` text DEFAULT 'rtl' NOT NULL,
	`cover_page_id` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_volume_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `account_userId_idx` ON `account` (`user_id`);--> statement-breakpoint
CREATE INDEX `session_userId_idx` ON `session` (`user_id`);--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);--> statement-breakpoint
CREATE INDEX `chapter_volumeId_idx` ON `chapter` (`volume_id`);--> statement-breakpoint
CREATE INDEX `chapter_userId_idx` ON `chapter` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `chapter_volumeId_chapterNumber_uidx` ON `chapter` (`volume_id`,`chapter_number`);--> statement-breakpoint
CREATE INDEX `character_volumeId_idx` ON `character` (`volume_id`);--> statement-breakpoint
CREATE INDEX `character_userId_idx` ON `character` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `character_volumeId_name_uidx` ON `character` (`volume_id`,`name`);--> statement-breakpoint
CREATE INDEX `page_chapterId_idx` ON `page` (`chapter_id`);--> statement-breakpoint
CREATE INDEX `page_userId_idx` ON `page` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `page_chapterId_pageNumber_uidx` ON `page` (`chapter_id`,`page_number`);--> statement-breakpoint
CREATE INDEX `panel_pageId_idx` ON `panel` (`page_id`);--> statement-breakpoint
CREATE INDEX `panel_userId_idx` ON `panel` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `panel_pageId_orderIndex_uidx` ON `panel` (`page_id`,`order_index`);--> statement-breakpoint
CREATE INDEX `speech_bubble_panelId_idx` ON `speech_bubble` (`panel_id`);--> statement-breakpoint
CREATE INDEX `speech_bubble_pageId_idx` ON `speech_bubble` (`page_id`);--> statement-breakpoint
CREATE INDEX `speech_bubble_userId_idx` ON `speech_bubble` (`user_id`);--> statement-breakpoint
CREATE INDEX `speech_bubble_characterId_idx` ON `speech_bubble` (`character_id`);--> statement-breakpoint
CREATE INDEX `volume_userId_idx` ON `volume` (`user_id`);