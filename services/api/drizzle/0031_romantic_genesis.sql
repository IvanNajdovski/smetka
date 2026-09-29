ALTER TABLE "chains" ADD COLUMN "website_url" varchar(512);--> statement-breakpoint
ALTER TABLE "chains" ADD COLUMN "logo_url" varchar(512);--> statement-breakpoint
ALTER TABLE "chains" ADD COLUMN "image_url" varchar(512);--> statement-breakpoint
ALTER TABLE "chains" ADD COLUMN "enabled" boolean DEFAULT true NOT NULL;