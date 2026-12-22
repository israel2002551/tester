-- Hide a sale announcement imported as a N22 product.
--
-- "DAY 6/7! ONE DAY LEFT!" (6a0a9b33-e1f0-495d-8157-f22a5f2f40c2) is a
-- jewellery shop's sale post from the NUIS MARKETPLACE WhatsApp group (sale
-- valid 13-19 December), not a product. The collector read N20 out of it,
-- so it was live at N22 and was the cheapest listing on the site ("from N22"
-- on the Benin City page).
--
-- The product is hidden (status rejected, as for other non-products) and its
-- WhatsApp listing is marked removed, so the seller's catalog drops it and it
-- cannot be edited back. Only the promo post at N22 matches; running this
-- again changes nothing. The new-product alert is switched off while it runs.
--
-- To undo:
--   update public.whatsapp_listing_meta set deleted_at = null
--    where product_id = '6a0a9b33-e1f0-495d-8157-f22a5f2f40c2';
--   update public.products set status = 'active'
--    where id = '6a0a9b33-e1f0-495d-8157-f22a5f2f40c2';

do $$
begin
  perform set_config('buysell.skip_product_notify', 'on', true);

  update public.products
     set status = 'rejected'
   where id = '6a0a9b33-e1f0-495d-8157-f22a5f2f40c2'
     and name like '%DAY 6/7! ONE DAY LEFT!%'
     and price = 22
     and status is distinct from 'rejected';

  update public.whatsapp_listing_meta
     set deleted_at = now()
   where product_id = '6a0a9b33-e1f0-495d-8157-f22a5f2f40c2'
     and deleted_at is null
     and exists (
       select 1 from public.products p
        where p.id = '6a0a9b33-e1f0-495d-8157-f22a5f2f40c2' and p.status = 'rejected'
     );

  perform set_config('buysell.skip_product_notify', 'off', true);
end;
$$;
