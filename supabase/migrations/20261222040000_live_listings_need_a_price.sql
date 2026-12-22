-- A listing can only be live with a price above N0.
--
-- On 22 December 2026 the only N0 product was a duplicate smartwatch left by
-- an old supplier import (20261222030000). This makes the database refuse
-- any listing that is active (shown to buyers) with no price, a price of N0
-- or less, whichever code writes it. Hidden listings (pending, paused, ...)
-- may still have no price.
--
-- The code that puts listings live checks first, so sellers and admins get a
-- clear message instead of a database error: manage-product (the seller's
-- on/off switch), admin-action (unsuspending a seller turns on only priced
-- listings), whatsapp-listing-action and manage-dropship. The bulk
-- "Activate all pending" below skips unpriced listings instead of failing.
--
-- Running this again changes nothing. To remove the rule:
--   alter table public.products drop constraint products_live_needs_price;

alter table public.products drop constraint if exists products_live_needs_price;
alter table public.products
  add constraint products_live_needs_price
  check (status is distinct from 'active' or (price is not null and price > 0));

-- "Activate all pending" for WhatsApp imports: as before, plus "p.price > 0",
-- so one unpriced import cannot make the whole batch fail.
create or replace function public.buysell_activate_whatsapp_listings(p_product_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  activated integer;
begin
  perform set_config('buysell.skip_product_notify', 'on', true);
  update public.products p
     set status = 'active',
         condition = 'new',
         stock_quantity = greatest(coalesce(p.stock_quantity, 0), 10)
   where p.id = any(p_product_ids)
     and p.status = 'pending'
     and p.price > 0
     and exists (
       select 1 from public.whatsapp_listing_meta m
        where m.product_id = p.id and m.sold_at is null and m.deleted_at is null
     );
  get diagnostics activated = row_count;
  perform set_config('buysell.skip_product_notify', 'off', true);
  return activated;
end;
$$;
revoke all on function public.buysell_activate_whatsapp_listings(uuid[]) from public, anon, authenticated;
grant execute on function public.buysell_activate_whatsapp_listings(uuid[]) to service_role;
