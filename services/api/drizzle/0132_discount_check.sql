-- Promotions whose named old price isn't what the shop charged before
-- (services/ingest/discount_check.py): `regular` holds the usual price
-- instead (null when the promotion is no cheaper), and these keep the old
-- price the shop names, its usual price and the last day it charged it.
-- Additive, safe to run twice; run it before the code.
ALTER TABLE "gold_chain_prices" ADD COLUMN IF NOT EXISTS "claimed_regular" double precision;
ALTER TABLE "gold_chain_prices" ADD COLUMN IF NOT EXISTS "usual" double precision;
ALTER TABLE "gold_chain_prices" ADD COLUMN IF NOT EXISTS "usual_until" date;
