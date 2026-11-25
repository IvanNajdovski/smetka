-- branches of chains whose prices are national (dm.mk's flyer, Eurofarm's
-- online shop): rows for the chain page's map and for receipts' address
-- match. They get no price rows; prices stay on the chain's one synthetic
-- store, which the chain page hides once a chain has branches.
ALTER TABLE "stores" ADD COLUMN "locator_only" boolean DEFAULT false NOT NULL;
