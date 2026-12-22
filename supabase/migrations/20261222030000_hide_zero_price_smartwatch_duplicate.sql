-- The only product priced N0: a duplicate smartwatch listing.
--
-- "2025 new smartwatch answer call outdoor sports watch led - Temu Nigeria"
-- was listed twice by the same seller on 13 July 2026, two minutes apart:
--   112efc0f-f521-4c9c-a850-5cd67bc83e9c  N17,280, seller price N16,000 (kept)
--   6bc74104-7f35-4211-a341-755c05eaca9e  N0, stock 999, a Temu photo and a
--     description that is only the Temu supplier link (an old supplier import)
--
-- The N0 copy is hidden (status rejected, as for other duplicates). Sellers
-- can switch a listing back on from their dashboard, so it also takes the
-- real listing's price and description: it can never show N0 or the supplier
-- link again. Its old description is kept in public.description_price_cleanup.
-- Running this again changes nothing.
--
-- To undo:
--   alter table public.products disable trigger on_product_published;
--   update public.products p set price = 0, original_price = 0, status = 'active',
--          description = c.old_description
--     from public.description_price_cleanup c
--    where c.product_id = p.id and p.id = '6bc74104-7f35-4211-a341-755c05eaca9e';
--   alter table public.products enable trigger on_product_published;

insert into public.description_price_cleanup (product_id, old_name, new_name, old_description, new_description)
select dup.id, dup.name, dup.name, dup.description, kept.description
  from public.products dup
  join public.products kept on kept.id = '112efc0f-f521-4c9c-a850-5cd67bc83e9c'
 where dup.id = '6bc74104-7f35-4211-a341-755c05eaca9e'
   and coalesce(dup.price, 0) = 0
   and kept.price > 0
on conflict (product_id) do nothing;

alter table public.products disable trigger on_product_published;
update public.products dup
   set price = kept.price,
       original_price = kept.price,
       description = kept.description,
       status = 'rejected'
  from public.products kept
 where dup.id = '6bc74104-7f35-4211-a341-755c05eaca9e'
   and kept.id = '112efc0f-f521-4c9c-a850-5cd67bc83e9c'
   and coalesce(dup.price, 0) = 0
   and kept.price > 0;
alter table public.products enable trigger on_product_published;
