-- "Activate all pending" for the WhatsApp import review queue.
--
-- Every product that goes live calls notify-new-product (trigger
-- on_product_published), which sends each buyer a push notification. Making
-- the 195 pending imports live one by one would send each buyer 195
-- notifications, so the bulk action publishes them with that per-product
-- call switched off, and whatsapp-listing-action then sends one notification
-- for the batch ("N new products are live").
--
-- 1. notify_new_product_fn skips the call while buysell.skip_product_notify
--    is 'on' for the current transaction. Otherwise it is unchanged.
-- 2. buysell_activate_whatsapp_listings(ids) makes the given WhatsApp imports
--    live (only those still pending review and not sold or removed), exactly
--    as the single Activate button does: status active, condition new, at
--    least 10 in stock. It returns how many went live. Only the service role
--    (the whatsapp-listing-action Edge Function) can call it.

create or replace function public.notify_new_product_fn()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'net'
as $function$
    begin
      -- A bulk activation sends one notification for the whole batch itself.
      if coalesce(current_setting('buysell.skip_product_notify', true), '') = 'on' then
        return new;
      end if;
      begin
        perform net.http_post(
          url := 'https://tqxljdkavljlythspeej.supabase.co/functions/v1/notify-new-product',
          headers := '{"Content-Type": "application/json"}'::jsonb,
          body := jsonb_build_object(
            'type', TG_OP,
            'record', row_to_json(NEW),
            'old_record', case when TG_OP = 'UPDATE' then row_to_json(OLD) else null end
          )
        );
      exception when others then
        -- Keep product creation/updates resilient even if async notification worker has issues
        null;
      end;
      return new;
    end;
    $function$;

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
