-- The network (AS number) a visitor of the public API came from, for Admin >
-- Traffic: a provider's address can be many customers, a hosting company's is
-- rarely a shopper. NULL until Cloudflare sends it (deploy/README.md). Safe
-- to run twice; run it before deploying the code that writes it.
ALTER TABLE "traffic_visitors" ADD COLUMN IF NOT EXISTS "asn" integer;
