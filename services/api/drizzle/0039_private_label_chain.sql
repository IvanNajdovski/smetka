-- Store brands (2026-09-27): a brand can be a retail chain's own label.
-- Hand-written like 0034-0038.
ALTER TABLE "brands" ADD COLUMN "private_label_chain_id" uuid;
--> statement-breakpoint
ALTER TABLE "brands" ADD CONSTRAINT "brands_private_label_chain_id_chains_id_fk" FOREIGN KEY ("private_label_chain_id") REFERENCES "public"."chains"("id") ON DELETE set null ON UPDATE no action;
