-- Admin > Traffic: what each visitor of the public API took per UTC day,
-- the busiest routes, and blocked visitors. A visitor is an IPv4 address or
-- an IPv6 /64. Days older than 30 days are deleted by the API; an expired
-- block too. Safe to run twice and before the code that uses it.
CREATE TABLE IF NOT EXISTS "traffic_visitors" (
  "day" date NOT NULL,
  "visitor" varchar(50) NOT NULL,
  "requests" integer DEFAULT 0 NOT NULL,
  "refused" integer DEFAULT 0 NOT NULL,
  "listing" integer DEFAULT 0 NOT NULL,
  "product" integer DEFAULT 0 NOT NULL,
  "price_check" integer DEFAULT 0 NOT NULL,
  "barcode" integer DEFAULT 0 NOT NULL,
  "browsers" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "last_seen" timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY ("day", "visitor")
);
CREATE TABLE IF NOT EXISTS "traffic_routes" (
  "day" date NOT NULL,
  "route" varchar(160) NOT NULL,
  "requests" integer DEFAULT 0 NOT NULL,
  "refused" integer DEFAULT 0 NOT NULL,
  PRIMARY KEY ("day", "route")
);
CREATE TABLE IF NOT EXISTS "traffic_blocks" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "visitor" varchar(50) NOT NULL,
  "user_agent" varchar(120),
  "note" text,
  "created_by" uuid REFERENCES "app_users"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "expires_at" timestamp with time zone
);
CREATE UNIQUE INDEX IF NOT EXISTS "traffic_blocks_target" ON "traffic_blocks" ("visitor", coalesce("user_agent", ''));
CREATE INDEX IF NOT EXISTS "traffic_blocks_by_creator" ON "traffic_blocks" ("created_by");
