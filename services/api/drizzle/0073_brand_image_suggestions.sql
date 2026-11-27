-- To review > Brand images: logos and brand images a search found that a
-- person hasn't confirmed (the brand twin of gold_image_suggestions).
CREATE TABLE IF NOT EXISTS "brand_image_suggestions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "brand_id" uuid NOT NULL REFERENCES "brands"("id") ON DELETE CASCADE,
  "kind" varchar(10) NOT NULL,
  "file_name" varchar(255) NOT NULL,
  "source_url" varchar(1024) NOT NULL,
  "note" varchar(255),
  "status" varchar(20) DEFAULT 'pending' NOT NULL,
  "decided_by" uuid REFERENCES "app_users"("id"),
  "decided_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "brand_image_suggestions_brand_kind_source_unique" UNIQUE ("brand_id", "kind", "source_url"),
  CONSTRAINT "brand_image_suggestions_kind_check" CHECK ("kind" IN ('logo', 'image'))
);
CREATE INDEX IF NOT EXISTS "brand_image_suggestions_brand_id_idx" ON "brand_image_suggestions" ("brand_id");
CREATE INDEX IF NOT EXISTS "brand_image_suggestions_status_idx" ON "brand_image_suggestions" ("status");
CREATE INDEX IF NOT EXISTS "brand_image_suggestions_decided_by_idx" ON "brand_image_suggestions" ("decided_by");
