-- Dropship supplier links and costs stay private to the seller.
--
-- Importing a product from a supplier link (Temu, AliExpress, Amazon) wrote
-- "Imported directly from Temu. URL: <link>" into the product description,
-- where buyers could open it and see the supplier's price. It also saved the
-- supplier cost on the product (products.dropship_supplier_cost), a column
-- anyone can read with the site's public key.
--
-- The supplier link now goes in public.dropship_imports.source_url, next to
-- the supplier cost that table already keeps. Sellers can read only their own
-- rows there (policy "Sellers view own dropship imports"), and the seller's
-- dropship dashboard shows the link. manage-dropship no longer writes either
-- one on the product. On 22 December 2026 no product had a supplier link in
-- its description or a supplier cost on it, so there is nothing to move.
--
-- Running this again changes nothing.

alter table public.dropship_imports add column if not exists source_url text;
