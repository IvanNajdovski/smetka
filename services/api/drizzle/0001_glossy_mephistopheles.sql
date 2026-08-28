CREATE INDEX "fiscal_devices_store_id_idx" ON "fiscal_devices" USING btree ("store_id");--> statement-breakpoint
CREATE INDEX "notification_log_user_id_product_id_store_id_idx" ON "notification_log" USING btree ("user_id","product_id","store_id");--> statement-breakpoint
CREATE INDEX "price_observations_product_id_observed_on_idx" ON "price_observations" USING btree ("product_id","observed_on");--> statement-breakpoint
CREATE INDEX "product_aliases_product_id_idx" ON "product_aliases" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "receipt_lines_receipt_id_idx" ON "receipt_lines" USING btree ("receipt_id");--> statement-breakpoint
CREATE INDEX "receipt_lines_product_id_idx" ON "receipt_lines" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "receipts_user_id_idx" ON "receipts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "receipts_store_id_idx" ON "receipts" USING btree ("store_id");--> statement-breakpoint
CREATE INDEX "user_product_stats_product_id_idx" ON "user_product_stats" USING btree ("product_id");