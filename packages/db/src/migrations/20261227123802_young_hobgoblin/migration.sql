CREATE TABLE `audio_asset` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`content_hash` text NOT NULL,
	`voice_id` text NOT NULL,
	`model_id` text NOT NULL,
	`emotion` text DEFAULT '' NOT NULL,
	`audio_r2_key` text NOT NULL,
	`timing_r2_key` text NOT NULL,
	`duration_ms` integer NOT NULL,
	`char_count` integer NOT NULL,
	`byte_size` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_audio_asset_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `bubble_audio` (
	`id` text PRIMARY KEY,
	`speech_bubble_id` text NOT NULL,
	`chapter_id` text NOT NULL,
	`page_id` text NOT NULL,
	`user_id` text NOT NULL,
	`audio_asset_id` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`error_message` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_bubble_audio_speech_bubble_id_speech_bubble_id_fk` FOREIGN KEY (`speech_bubble_id`) REFERENCES `speech_bubble`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_bubble_audio_chapter_id_chapter_id_fk` FOREIGN KEY (`chapter_id`) REFERENCES `chapter`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_bubble_audio_page_id_page_id_fk` FOREIGN KEY (`page_id`) REFERENCES `page`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_bubble_audio_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_bubble_audio_audio_asset_id_audio_asset_id_fk` FOREIGN KEY (`audio_asset_id`) REFERENCES `audio_asset`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `user_quota` (
	`user_id` text PRIMARY KEY,
	`monthly_char_limit` integer NOT NULL,
	`monthly_char_used` integer DEFAULT 0 NOT NULL,
	`monthly_page_limit` integer NOT NULL,
	`monthly_page_used` integer DEFAULT 0 NOT NULL,
	`period_start` integer NOT NULL,
	`byok_elevenlabs_key_encrypted` text,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_user_quota_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `chapter` ADD `audio_status` text DEFAULT 'idle' NOT NULL;--> statement-breakpoint
ALTER TABLE `chapter` ADD `audio_workflow_instance_id` text;--> statement-breakpoint
ALTER TABLE `chapter` ADD `audio_error_message` text;--> statement-breakpoint
CREATE INDEX `audio_asset_userId_idx` ON `audio_asset` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `audio_asset_userId_contentHash_uidx` ON `audio_asset` (`user_id`,`content_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `bubble_audio_speechBubbleId_uidx` ON `bubble_audio` (`speech_bubble_id`);--> statement-breakpoint
CREATE INDEX `bubble_audio_chapterId_idx` ON `bubble_audio` (`chapter_id`);--> statement-breakpoint
CREATE INDEX `bubble_audio_pageId_idx` ON `bubble_audio` (`page_id`);--> statement-breakpoint
CREATE INDEX `bubble_audio_userId_idx` ON `bubble_audio` (`user_id`);--> statement-breakpoint
CREATE INDEX `bubble_audio_audioAssetId_idx` ON `bubble_audio` (`audio_asset_id`);