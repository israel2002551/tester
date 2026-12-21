-- Line breaks in descriptions written by 20261222010000.
--
-- That migration's file was saved with Windows line endings, so the line
-- breaks inside its text went into 80 descriptions as \r\n instead of \n,
-- unlike every other description. This turns them back into \n. The text is
-- otherwise unchanged. Line breaks are written as E'\r\n' escapes here, so
-- this file's own line endings do not matter. Running it again changes nothing.

alter table public.products disable trigger on_product_published;
update public.products p
   set description = replace(p.description, E'\r\n', E'\n')
  from public.description_price_cleanup c
 where c.product_id = p.id
   and p.description like E'%\r\n%';
alter table public.products enable trigger on_product_published;

update public.description_price_cleanup
   set new_description = replace(new_description, E'\r\n', E'\n')
 where new_description like E'%\r\n%';
