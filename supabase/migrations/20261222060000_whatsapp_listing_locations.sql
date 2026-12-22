-- Give every WhatsApp listing a real location.
--
-- On 22 December 2026, 4,393 of the 4,919 imported WhatsApp listings
-- had no location, so the shop showed "Nigeria". About 110 more had caption
-- text the collector mistook for a place: "black and white", "colours",
-- "the moment", "nadia bakery / Place your". Almost every listing that did
-- name a place was in Benin City, in every approved group.
--
-- whatsapp-listing-action now gives each new import a location with
-- importedLocation() (supabase/functions/_shared/places.js). This applies
-- the same rule to the listings already imported:
--   - a known city or area is kept, written one way: "Ugbowo" -> "Ugbowo,
--     Benin City", "BENIN CITY" -> "Benin City";
--   - a street the city list does not know stays, in Benin City: "Airport
--     Road" -> "Airport Road, Benin City";
--   - a place in another state stays as written ("Akungba-Akoko, Ondo State");
--   - empty or not a place -> "Benin City".
--
-- The list below is every location value the imported listings had, with
-- what it becomes (109 values, 4,754 listings). Only WhatsApp imports
-- change; products sellers list themselves keep what they typed. A listing
-- whose location changed after this file was written does not match its old
-- value, so it is left alone. Running this again changes nothing.
--
-- The "new product" alert trigger runs on every product update; it is
-- switched off while this runs so the update does not queue ~4800 alert calls.

do $$
declare
  changed integer;
begin
  perform set_config('buysell.skip_product_notify', 'on', true);

  update public.products p
     set location = v.new_location
    from (values
    (E'', E'Benin City'),
    (E'Ugbowo', E'Ugbowo, Benin City'),
    (E'Benin', E'Benin City'),
    (E'Benin city', E'Benin City'),
    (E'black and white', E'Benin City'),
    (E'BENIN CITY', E'Benin City'),
    (E'UNIBEN', E'UNIBEN, Benin City'),
    (E'colours', E'Benin City'),
    (E'nadia bakery\nPlace your', E'Benin City'),
    (E'timate outdoor dining', E'Benin City'),
    (E'colors', E'Benin City'),
    (E'Sapele road', E'Sapele Road, Benin City'),
    (E'chFeatures', E'Benin City'),
    (E'Ekenwan', E'Ekenwan, Benin City'),
    (E'Upper Mission', E'Upper Mission, Benin City'),
    (E'accurately', E'Benin City'),
    (E'Aduwawa', E'Aduwawa, Benin City'),
    (E'Amagba', E'Amagba, Benin City'),
    (E'New Benin', E'New Benin, Benin City'),
    (E'Ugbor', E'Ugbor, Benin City'),
    (E'Airport Road', E'Airport Road, Benin City'),
    (E'Ekewan road', E'Ekewan Road, Benin City'),
    (E'Ekosodin', E'Ekosodin, Benin City'),
    (E'GRA', E'GRA, Benin City'),
    (E'Ovbiogie', E'Ovbiogie, Benin City'),
    (E'Sapele Road', E'Sapele Road, Benin City'),
    (E'sizes', E'Benin City'),
    (E'Ugbowo, Benin', E'Ugbowo, Benin City'),
    (E'any color of your choice', E'Benin City'),
    (E'BENIN', E'Benin City'),
    (E'Benin city, Edo state', E'Benin City'),
    (E'Benin Edo state', E'Benin City'),
    (E'Egor', E'Egor, Benin City'),
    (E'Ekehuan Rd', E'Ekehuan Road, Benin City'),
    (E'Off Airport Road', E'Off Airport Road, Benin City'),
    (E'Oluku', E'Oluku, Benin City'),
    (E'stock', E'Benin City'),
    (E'the moment', E'Benin City'),
    (E'Upper Ekewan', E'Upper Ekewan, Benin City'),
    (E'affordable prices', E'Benin City'),
    (E'AI voice assistant', E'Benin City'),
    (E'Airport', E'Benin City'),
    (E'Airport rd', E'Airport Road, Benin City'),
    (E'Airport Road, Irhirhi', E'Airport Road, Irhirhi, Benin City'),
    (E'ALDO SLIDE', E'Benin City'),
    (E'ash', E'Benin City'),
    (E'Aso Rock, Isihor', E'Aso Rock, Isihor, Benin City'),
    (E'atioc', E'Benin City'),
    (E'BDPA', E'BDPA, Benin City'),
    (E'Bdpa, Ugbowo', E'BDPA, Ugbowo, Benin City'),
    (E'BDPA, Ugbowo', E'BDPA, Ugbowo, Benin City'),
    (E'Benin City, Edo', E'Benin City'),
    (E'Benin City, Edo State', E'Benin City'),
    (E'Brown', E'Benin City'),
    (E'Brown and wine only  no', E'Benin City'),
    (E'brown blue and black', E'Benin City'),
    (E'brown color only', E'Benin City'),
    (E'ch Full HD', E'Benin City'),
    (E'cluding English', E'Benin City'),
    (E'clusive \n\nWhite and gold', E'Benin City'),
    (E'COACH SLIDE', E'Benin City'),
    (E'Country Home', E'Country Home, Benin City'),
    (E'different colors', E'Benin City'),
    (E'different fonts \n\nColors', E'Benin City'),
    (E'display colors', E'Benin City'),
    (E'Edo state', E'Benin City'),
    (E'Egba Bypass', E'Egba Bypass, Benin City'),
    (E'Egor, Egbaen', E'Egor, Egbaen, Benin City'),
    (E'Ekenwan Rd', E'Ekenwan Road, Benin City'),
    (E'Ekenwan road', E'Ekenwan Road, Benin City'),
    (E'Ekenwan Road', E'Ekenwan Road, Benin City'),
    (E'Ekewan Road', E'Ekewan Road, Benin City'),
    (E'Ekwenka', E'Benin City'),
    (E'English', E'Benin City'),
    (E'Evidence, Isihor', E'Evidence, Isihor, Benin City'),
    (E'Iguosa, Mary D Queen Road', E'Iguosa, Mary D Queen Road, Benin City'),
    (E'Ikota lagos', E'Ikota, Lagos'),
    (E'Ikpoba Hill', E'Ikpoba Hill, Benin City'),
    (E'Irihrih, Airport Road', E'Irihrih, Airport Road, Benin City'),
    (E'Irrhiri', E'Irrhiri, Benin City'),
    (E'Isihor', E'Isihor, Benin City'),
    (E'Isihor Evidence', E'Isihor Evidence, Benin City'),
    (E'Iyowa', E'Iyowa, Benin City'),
    (E'ked', E'Benin City'),
    (E'nadia', E'Benin City'),
    (E'OCX', E'Benin City'),
    (E'Oghere, Sapele Road', E'Oghere, Sapele Road, Benin City'),
    (E'Ojodu', E'Ojodu, Lagos'),
    (E'Okabere, Sapele Road', E'Okabere, Sapele Road, Benin City'),
    (E'Okhoromi Airport Rd', E'Okhoromi Airport Road, Benin City'),
    (E'Okhuarobo Street', E'Okhuarobo Street, Benin City'),
    (E'Oti general', E'Benin City'),
    (E'Red', E'Benin City'),
    (E'Sapele Rd Bypass', E'Sapele Road Bypass, Benin City'),
    (E'Sapele Road Uteh', E'Sapele Road Uteh, Benin City'),
    (E'Sapele Road, RCC', E'Sapele Road, RCC, Benin City'),
    (E'Siloko road', E'Siloko Road, Benin City'),
    (E'silver', E'Benin City'),
    (E'size', E'Benin City'),
    (E'St saviour', E'St Saviour, Benin City'),
    (E'store', E'Benin City'),
    (E'The Clouds\n\nThank you for', E'Benin City'),
    (E'the time', E'Benin City'),
    (E'Uniben', E'UNIBEN, Benin City'),
    (E'Upper Ekenwen', E'Upper Ekenwen, Benin City'),
    (E'Upper Mission Road', E'Upper Mission Road, Benin City'),
    (E'Uselu', E'Uselu, Benin City'),
    (E'ways you would never', E'Benin City'),
    (E'ZINO', E'Benin City')
    ) as v(old_location, new_location)
   where coalesce(p.location, '') = v.old_location
     and exists (select 1 from public.whatsapp_listing_meta m where m.product_id = p.id);
  get diagnostics changed = row_count;

  perform set_config('buysell.skip_product_notify', 'off', true);
  raise notice 'WhatsApp listing locations updated: %', changed;
end;
$$;
