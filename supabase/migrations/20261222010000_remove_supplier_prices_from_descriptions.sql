-- Supplier prices taken out of product descriptions, 22 December 2026.
--
-- Imported WhatsApp posts often kept the seller's price in the text, e.g.
-- "16000 boxed" on a listing that sells for N17,280 once BUYSELL's
-- commission is added, so buyers could see the markup. Older listings also
-- carried AI-written lines such as "now available for just N18000".
--
-- 230 products change:
--   - 230 descriptions lose every price: the supplier price in any
--     form (16000, 16,000, 16k), resell and retail prices, "Sales 7000",
--     "Price: N25,000", "for just N18000" and similar. Specifications stay
--     (9500 W, 33,000mAh, sizes, model numbers, years).
--   - Where a listing offers several sizes or items at different prices,
--     the description now says which one the price shown is for.
--   - 20 products whose name was the price ("19000 boxed", "ASH 14500")
--     get a name taken from their photos.
--
-- The new text is written out below; the old text is not, because it holds
-- the supplier prices. Each product changes only if its name and description
-- are still exactly what was reviewed (checked by md5), so running this again,
-- or after a seller edits a listing, changes nothing for that listing.
--
-- The old name and description of each product are kept in
-- public.description_price_cleanup, which only the service role can read.
--
-- To undo:
--   alter table public.products disable trigger on_product_published;
--   update public.products p set name = c.old_name, description = c.old_description
--     from public.description_price_cleanup c where c.product_id = p.id;
--   alter table public.products enable trigger on_product_published;

create table if not exists public.description_price_cleanup (
  product_id uuid primary key references public.products (id) on delete cascade,
  old_name text not null,
  new_name text not null,
  old_description text,
  new_description text not null,
  cleaned_at timestamptz not null default now()
);
alter table public.description_price_cleanup enable row level security;
revoke all on public.description_price_cleanup from anon, authenticated;

drop table if exists buysell_price_cleanup;
create temporary table buysell_price_cleanup (
  product_id uuid primary key,
  old_description_md5 text not null,
  old_name_md5 text not null,
  new_name text not null,
  new_description text not null
);

insert into buysell_price_cleanup (product_id, old_description_md5, old_name_md5, new_name, new_description) values
  ('7c9d3e47-3eae-4d7e-973e-b947bcd18106', '88f17b490ce35131c6caf7b3950ced27', '4e55d72f75a452fd572d2ed97093d9cd',
   '1  functional double sided silicone cleaning surface - Temu Nigeria',
   'Get the ultimate cleaning companion with our functional double-sided silicone cleaning surface. This innovative tool makes cleaning a breeze, providing a durable and efficient way to wipe down surfaces, and its double-sided design ensures you can tackle any mess with ease. You can experience the convenience of a high-quality cleaning surface, delivered right to your doorstep through our reliable dropship service.'),
  ('c92fca74-ad1b-4f3e-98c9-59813d56a702', '0dd3d4dbaa92837b4170275317f3cd21', '85c4e3e975370566714a804a3bf49461',
   '2 pcs Random colour tongue scraper',
   'Get fresh breath and a healthier smile with our 2 pcs Random colour tongue scraper, now available. This new and effective oral care tool helps remove bacteria and debris from the surface of your tongue, leaving you with a clean and confident feel. By using our tongue scraper, you can say goodbye to bad breath and hello to a brighter, more radiant you, all from the comfort of your own home in Nigeria.'),
  ('6e0ae9af-6d08-4ce3-9db7-691d9aed0d95', '3af05ebd63553096cd01a6dbded1505b', 'a4b42a58da2b23b4413509acc44543ff',
   'Esp32 development board 30pin Bluetooth and WiFi compatible type c',
   'Experience the power of IoT development with our brand new Esp32 development board, featuring 30pin Bluetooth and WiFi compatibility, and convenient Type C connectivity. This cutting-edge board is perfect for makers, hobbyists, and professionals looking to create innovative projects, and the best part is it''s available right here in Nigeria. Get yours today and start building your next big idea with a reliable and efficient tool that''s designed to take your projects to the next level.'),
  ('cec5e17a-d232-40cc-87df-38a3bdd6fa50', '605810528b40884d6428bcd0abe503bf', '14e3e807b094f8dfd3bed4aa91e34e98',
   '1pc Long Flexible Bristles Fan Cleaning Brush',
   'Get your hands on our Long Flexible Bristles Fan Cleaning Brush, a must-have for keeping your electronics dust-free and functioning optimally. This innovative brush is designed to reach tight spaces, making it easy to clean hard-to-reach areas of your fans and other electronics, and it''s now available for purchase. With this brush, you can say goodbye to dust and dirt, and hello to improved airflow and device performance, all from the comfort of your own home in Nigeria.'),
  ('59faf4ed-7e15-4b12-9edc-339bd15e902d', '0e72aa7cf0ef1b7a37649b7b1a332386', 'b1fc5bc8f0a86158ae49fc527ba82834',
   'Unifi6 access point',
   'Experience seamless and reliable wireless connectivity with our brand new Unifi6 access point, now available in Nigeria. This cutting-edge device offers unparalleled performance, scalability, and ease of use, making it perfect for homes, offices, and businesses looking to upgrade their network infrastructure. You can elevate your online experience and stay connected without interruptions, backed by our commitment to quality and customer satisfaction.'),
  ('a9e63820-128d-41b3-8cd2-4275e328fca3', '98255b30306456c37784d5e21d17fb5b', '7129681832ad4009f808f5536a88a7df',
   'Smartwatch Men Women Wristwatches Smart Watch Message Fitness Monitor Bracelet Birthday Gift Elec...',
   'Stay connected and on top of your fitness goals with our sleek and feature-packed smartwatch, available now in Nigeria. This versatile timepiece allows you to receive messages, track your daily activities, and monitor your health, making it the perfect accessory for men and women alike. Whether you''re looking to elevate your personal style or gift someone special, our smartwatch is a great choice, offering excellent value and reliability in a single package.'),
  ('cd798ba4-c0d7-4da4-b881-10b7e446922c', 'dd83d375f89d77a7b1f95b0b4f2970e6', 'c36476ea22efb0d31ca398895f968b4b',
   'Women All-Season Flat soft upper sole shoes faux leather',
   'Elevate your style with our stunning Women All-Season Flat soft upper sole shoes, made from high-quality faux leather that ensures comfort and durability. Available in Nigeria, these shoes are perfect for any occasion, offering a versatile and chic look that will keep you standing out from the crowd. Get yours now and experience the perfect blend of fashion and comfort, delivered right to your doorstep in Nigeria.'),
  ('89f7e682-8aa5-49e3-828d-03e00d80fbf1', 'c54868f87329bb96dc79d341b8831bda', 'e833081a06e0e1aca260c340916b0a1d',
   'Female High Stiletto Heels. Pointed Toe Dress sandals with slip closure. Available in size 37-42',
   'Elevate your style with these stunning Female High Stiletto Heels, featuring a pointed toe design and slip closure for a sleek and sophisticated look. Available in Nigeria, these brand new dress sandals are perfect for special occasions, offering comfort and elegance that will make you stand out. Get yours now: a great value for a high-quality product that will take your fashion to the next level.'),
  ('0625296c-8a84-4a62-ac58-87c4e90e382d', '290d6ec35b699d93b7f3f5ef367b46a9', 'd5f975de4a18dc098edcdb5b47002619',
   'Elegant Solid Colour Faux Cover Women''s High-Top Knee-High Boots',
   'Elevate your style with our Elegant Solid Colour Faux Cover Women''s High-Top Knee-High Boots, now available. These stunning boots offer a perfect blend of comfort and sophistication, making them a must-have for any fashion-conscious woman. Get yours today: a great value for a high-quality product that''s sure to turn heads.'),
  ('cc77e78d-8c93-4a20-ae45-c0c985432bf5', '03079520ba96788f2d0f3d1d498a0156', 'e3ff8d13c9328df7f0491f7d5b3c4249',
   'Lenovo Zhaoyang K10 Tablet',
   'Experience the power and portability of the Lenovo Zhaoyang K10 Tablet, now available in Nigeria. This brand new device offers a seamless user experience with its high-performance processor, vibrant display, and long-lasting battery life, making it perfect for work, entertainment, and everyday use. With its sleek design and cutting-edge technology, you can stay connected and productive on the go, and with our reliable shipping, you can get it delivered right to your doorstep in Nigeria.'),
  ('d246f794-7c43-4c31-9c85-6adc1934f6ee', '126804bf60e51206465a610acc010cbb', '7b85b98a03b09123be59c57ed827fd4b',
   'ITMEIPC 7 inch Android 14 Tablet',
   'ITMEIPC 7 inch tablet, now available. This brand new device offers a seamless user experience, perfect for entertainment, work, or learning, with its sleek design and impressive features. With its affordability and cutting-edge technology, this tablet is a great choice for anyone in Nigeria looking for a reliable and efficient device. 4GB RAM + 32GB ROM'),
  ('41e71f8f-bacd-4c75-9c92-5774492d9a3f', '2df3c45d8da662bbe8bba42e331c1628', '8a61571b0f32231c274f62170c1e79d5',
   'Microtik router',
   'Experience fast and reliable internet connectivity with our brand new Microtik router, available for purchase in Nigeria. This powerful device offers advanced networking capabilities, ensuring seamless browsing and streaming for homes and businesses alike. You can elevate your online experience with this top-notch router, delivered right to your doorstep in Nigeria.'),
  ('6eeeeb2e-5ef7-4425-9c4c-285d6e8b93ce', 'd7c5aea11951cfda0a8f68259d145313', 'b6b3ea99774c97fbc261a16c189db097',
   'Fitted high-necked ribbed knitted top',
   'Stay stylish and comfortable with this fitted high-necked ribbed knitted top, perfect for any occasion. Made with high-quality materials, this new top is designed to provide a flattering fit and all-day comfort, and the best part is it''s available right here in Nigeria. Get yours now: a great value for a fashion piece that''s sure to elevate your wardrobe.'),
  ('8fb0a096-7872-4589-8df8-4777051696e2', '17c7c4c287b0c356bf222bdf85969a55', '7954e28c4b9a81f1b98cc38f8b510c2b',
   'Nee''s Nature hair growth oil',
   'Nee''s Nature hair growth oil is a premium solution for individuals seeking to promote healthy hair growth and strengthen their locks, available right here in Nigeria. This new and highly effective oil stimulates hair follicles, reduces breakage, and leaves your hair looking luscious and vibrant. You can experience the transformative power of Nee''s Nature hair growth oil and achieve the beautiful, full hair you''ve always desired.'),
  ('112efc0f-f521-4c9c-a850-5cd67bc83e9c', 'ebc98968a20ed5299f4bcf1dacff7674', '84e1295118a82bf567f46e02e77cedba',
   '2025 new smartwatch answer call outdoor sports watch led - Temu Nigeria',
   'Stay connected and on top of your fitness goals with the 2025 new smartwatch, now available in Nigeria. This sleek and feature-rich timepiece allows you to answer calls, track your outdoor sports activities, and stay informed with its LED display. With its cutting-edge technology and durable design, this smartwatch is the perfect accessory for anyone looking to elevate their mobile experience in Nigeria.'),
  ('ab511366-10e2-46fc-a7f5-45da87b9883c', 'd1d508493c3c259ac8b7def33ea48a48', '46f739c0b5d1a35bd3d75d7cbbcb116b',
   '45 in 1 sensors modules 16 kinds starter kit',
   'Get the ultimate 45 in 1 sensors modules 16 kinds starter kit, now available in Nigeria, and take your projects to the next level with this comprehensive bundle. This kit offers a wide range of sensors and modules, providing endless possibilities for innovation and experimentation, making it a must-have for makers, hobbyists, and professionals alike. You can unlock a world of creative possibilities with this starter kit, conveniently delivered right to your doorstep in Nigeria.'),
  ('8dbb2b4e-8a7c-4acf-881a-c6cc75899154', '588b724f91a2c11d4805a582cb0485c5', 'a85a9fef393febbe7a54b39575c9ea88',
   '10 inch drum set crash cymbals lattice cymbals splash',
   'Elevate your drumming experience with our 10 inch drum set crash cymbals lattice cymbals splash, now available in Nigeria. This brand new set offers a rich, vibrant sound and durable construction, perfect for musicians and music enthusiasts alike. By purchasing from us, you can trust that you''re getting a high-quality product delivered right to your doorstep in Nigeria, with the convenience and reliability of our dropship service.'),
  ('a9281c58-4cd1-49d0-b4fd-690a0c21103d', 'cc9277cf9e41a70ca29e00cea795747e', 'a221df9cee378240a44e67f408f62295',
   'dual purpose phone stand supports 240w   charging - Temu Nigeria',
   'Get the ultimate convenience with our dual-purpose phone stand that supports 240W fast charging, perfect for keeping your device powered up while you work or stream. This innovative accessory is now available in Nigeria, offering a reliable and efficient way to stay connected on-the-go. You can elevate your mobile experience with this high-quality phone stand, exclusively on Temu Nigeria.'),
  ('54d73e39-bd18-4752-8ace-f8ac187eb4e6', '25b8baf24727614e367428a2327e9cf1', '972305f30c31403bcaf2bb7942f79aa3',
   '1pc 21 98oz 33 81oz portable sports   water',
   'Stay hydrated on-the-go with our portable sports water bottle, available now in Nigeria. This durable and leak-proof bottle is perfect for fitness enthusiasts, athletes, and anyone who loves the outdoors, providing a convenient and healthy way to drink water throughout the day. With its sleek design and affordable price, you can quench your thirst and upgrade your hydration routine with this amazing product, delivered right to your doorstep in Nigeria.'),
  ('0e499310-462f-4f26-9cb3-38225514af17', '95a4a92ee55d73ead694ee464c3b0880', '269dede5bef02dea37005daad67c7c2f',
   'Raspberry Pi 5 Night Vision Camera 5MP 1080P Wide Angle IR-CUT FF AF Cameras Optional 2 Infrared ...',
   'Get the Raspberry Pi 5 Night Vision Camera, a top-notch 5MP 1080P wide angle camera with infrared capabilities, now available in Nigeria. This cutting-edge camera offers crystal-clear video recording, even in low-light conditions, making it perfect for security and surveillance needs. With its optional 2 infrared features, you can trust this camera to deliver high-quality footage, and with our reliable dropshipping service, you can have it delivered right to your doorstep in Nigeria.'),
  ('191e3e41-50c2-46f7-902e-689db82fc7ff', '4de90a9f76433a387a16f3e7f0970765', '890a539186aa53c16be369a65a05e32f',
   'Qaed Al Fursan Combo',
   'Experience the ultimate in stylish comfort with the Qaed Al Fursan Combo, now available in Nigeria. This fantastic combo offers a perfect blend of fashion and functionality, making it a must-have for anyone looking to elevate their wardrobe. With its high-quality design and affordable price, you can stay on-trend without breaking the bank, and with our reliable Nigerian marketplace, you can trust that you''re getting a genuine product delivered right to your doorstep.'),
  ('3cc6e175-2b13-47a8-b931-4346e1f6ed33', 'd977e7b38b0185e4bb2c19b97d9ca517', '7fba5353c5f61fbf551ecad4bdf1aafe',
   'MYSTICAL 4 IN 1 PERFUME SET',
   'Experience the essence of luxury with our MYSTICAL 4 IN 1 PERFUME SET, a unique collection of four distinct fragrances in one set, perfect for any occasion. This incredible value is now available in Nigeria, offering you a chance to elevate your style and confidence. With this set, you can enjoy a new scent every day, making it an ideal addition to your fashion collection.'),
  ('b8ce8c01-e7da-4834-b8d5-16fd60bc53b8', 'fdb6be2e473b4969066f5c62d50419b6', '281ea26b0e76d1faa65b03f8ee090061',
   'Storm Elixir Body Mist',
   'Experience the refreshing power of Storm Elixir Body Mist, a luxurious and long-lasting fragrance designed to keep you feeling fresh and confident all day. This amazing body mist is now available in Nigeria, offering an unbeatable combination of quality and affordability. With its unique blend of scents, Storm Elixir Body Mist is the perfect addition to your daily beauty routine, leaving you smelling great and feeling invigorated wherever you go.'),
  ('8fa5ad8c-252c-4cf3-9cc7-9aff36d2ec96', 'c13d45a7e4cf763de2bb6bc62b9512ca', '5eac7362cb8fd83a029ce3e0145eafc7',
   'Intense Noir Combo',
   'Elevate your style with the Intense Noir Combo, a must-have fashion essential now available in Nigeria. This stunning combo offers a perfect blend of elegance and sophistication, making it ideal for any occasion, and with its exceptional quality, you''re sure to turn heads. Get yours today and experience the best of fashion in Nigeria.'),
  ('3df2a8b2-8178-4da5-93f4-c45a9d48a1f5', '54416903ef9bae2d22a5e3bf43bca27b', '3de36a0658a53947420c69a81966bb2b',
   'UBOX PTZ CAMERAS',
   'Experience top-notch security with the UBOX PTZ Cameras, now available in Nigeria. These brand new cameras offer unparalleled surveillance capabilities, allowing you to monitor and protect your space with ease and precision. With the UBOX PTZ Cameras, you can enjoy crystal-clear video quality, seamless pan-tilt-zoom functionality, and enhanced security, all from the comfort of your own home or office in Nigeria.'),
  ('8aca2d24-456a-46c5-843d-fb3a4ae8e5bd', '208a5f1497a0c5de4d81a067bd765614', 'fcb3ecfe6885ed8f3fc70cd4d62d8689',
   'Original ubox zoom cameras',
   'Get the original ubox zoom cameras, now available in Nigeria, and experience crystal-clear photography like never before. With its advanced zoom features, you can capture life''s precious moments with precision and clarity, making it a must-have for photography enthusiasts and professionals alike. You can own this cutting-edge device, backed by our commitment to quality and authenticity, and take your photography skills to the next level.'),
  ('65c08e64-46d0-4ce8-bf1f-13f94f8724d6', 'dc020e069e0184da10788051f411350d', '87af8213ee3041bf70f1539ab3efff4c',
   'Enclaire 50ml',
   'Experience the luxury of Enclaire 50ml, a high-quality fragrance now available in Nigeria, offering a unique blend of scents to elevate your style and confidence. This new and authentic product is perfect for those seeking a sophisticated and long-lasting fragrance, and an affordable way to make a statement. With Enclaire 50ml, you can stay fresh and stylish all day, and its availability in the Nigerian market makes it easily accessible to you.'),
  ('82217f9c-3286-49fe-b829-03fd2abb06da', 'dbe5d36e0714e5fa10cb6d5ccb562376', '7cd51bee9bb8f9099956bda390a67ba1',
   'Rage and Rave 100ml',
   'Experience the ultimate in fragrance with Rage and Rave 100ml, a luxurious scent now available in Nigeria. This high-quality perfume is designed to evoke confidence and sophistication, making it perfect for any occasion. You can make a statement with Rage and Rave, a must-have addition to your fashion collection that''s now within reach in Nigeria.'),
  ('2221f04b-e5a3-4877-a61a-c5c1ee401c39', '59da06be8532b3680a065bc4c4df243f', '65ddc34275430bbfa16a28fb17e3e06c',
   'HUBLOT LEATHER WATCH',
   'HUBLOT LEATHER UNISEX

Comes with a leather box.'),
  ('db51e834-371f-4093-bb29-6a7ab9d9fe20', 'a0bf87929e0d0a1c86b63499b352ff3a', '72c479a3126aea9f28ea319d32826a1c',
   'Musamam 50ml',
   'Get the perfect fragrance with Musamam 50ml, a high-quality scent that is now available in Nigeria. This new product offers a long-lasting and refreshing aroma that is perfect for any occasion, making it a great addition to your fashion collection. Musamam 50ml is a great value for a product that is sure to elevate your style and confidence.'),
  ('e1881a8b-a6b6-4bee-8dbc-23d2bf51a95e', '1388609103f1a27bcc7df39d9aa146c1', '16bccd1c0b22a065570bc2dc8cc11552',
   'Female wrist stack set',
   'Female wrist stack set 🌸🩷

The price shown is for the set without the box.'),
  ('dfce548a-5bf5-4120-aa35-32adc572eaf2', 'b94a5d85732f4d06a3744563a13ed2c1', 'd9b3adf5e944ae979c3cc96152fcb09f',
   'Capri & Cool Reed Diffuser',
   'Capri & cool Reed Diffuser.
Fragrance oil is included in the package.

Smell is absolutely amazing

Details: Fragrance oil included'),
  ('242ce694-ad47-4523-97d7-d2d9125fecef', 'ad39a536517f5295dc8ae50ce0412239', '3b2f46a29d0543c170bb84c64b84e0ac',
   'Luxury female slippers',
   'Available in Sizes: 37 to 42'),
  ('9f858e60-4eea-4eb0-8741-6487508f180f', '597bd9327434db8d45c380ce01aafb36', '48979ed2726126c4fd2c08d4e9cc2159',
   '3 piece jewelry set',
   '3-piece jewellery set.'),
  ('d5f40e91-b10c-43c5-9733-27f50d2d25cc', '9a4dfadc5dc4ce0ba495709b45ce77a9', '01591ec8973afd0a002a61bcd75e1f17',
   'New Luxury Marble Glass Drawer Center Table',
   'New in 🔥

Luxury marble glass drawer center table

2 in 1 stylish marble center table

This stunning marble center table adds a touch of modern sophistication to any living space,e decor.

Details: Marble glass drawer, 2-in-1 stylish design'),
  ('a26b5e00-cf15-48da-b959-8c2cc597d8d4', 'e58cc7dc99bb2922e7eb6588d95ea77c', '32647a37ed57b8a5661a72ae980296ff',
   'Sokany Airfryer with 50pcs Free Paper',
   'Sokany Airfryer. Comes with 50pcs free airfryer paper

Brand: Sokany

Details: Includes 50 free airfryer papers'),
  ('a4e2d60c-55b8-4a87-aa28-4c7f91ef1b14', 'e6611d60e39d5a5f109667885a78d5ad', '9d813ec2f5eb0dfb551a1e66a68bbff1',
   '18 Liters Standard Sokany Oven/Toaster 1800 Watts',
   '18LITERS STANDARD SOKANY OVEN/ TOASTER
1800 WATTS

Brand: Sokany

Details: 18 Liters, 1800 Watts'),
  ('4d8a2144-7889-4302-b1de-a849e71bf312', 'ba00c62841cbbb8877bfad8808170034', '34ffcdade647b08714291ee97b215f82',
   'Sokanny 2in 1 speed hand blender',
   'Sokanny 2in 1 speed hand blender

Brand: Sokanny

Details: 2in 1 speed hand blender'),
  ('10116a28-9408-4083-a378-e35dd390b3f7', '389290e7e1d65895df18661ff59adc58', 'dc7fde624b81642103ac8f47fba4a508',
   'Sokany Digital Airfryer 8.5 Liters',
   'Sk 10106-8.5Liters sokany digital Airfryer

Brand: Sokany

Details: 8.5 Liters, Digital'),
  ('dd967588-15a4-4744-958d-da1430bb344f', 'f2d692736e38b9325e5a91e8457d5de9', '2603e43cb220e0e4c1804888bd12de45',
   'MORE MIX 2 IN 1 BLENDER',
   'MORE MIX 2 IN 1 BLENDER

Brand: MORE MIX

Details: 2 in 1 blender'),
  ('0cf3e49c-cbcc-445d-97c4-1e6d3a92c29c', '862becfda97ef4d96c2ec4b0f1b121f2', '9093f3ebd4977faad4e6fdc82947a3d6',
   'iPhone 18 Pro Max 256GB Brand New',
   'iPhone 18 Pro max
256gb
physical + eSIM
Brand new NON-Active ZA/A

Brand: Apple

Details: 256GB, physical + eSIM, Non-Active ZA/A'),
  ('bf20ffef-c870-4733-99dd-02f459ecf7ff', '8ecf0b8e407be4453b12c7554d88227b', '43f5609d89c5ff9ff345dc05e620f9ec',
   'Women’s Heels 2026',
   'Women’s heels 2026
Available Sizes: 37 to 42

Location: Benin City

Details: Sizes 37 to 42'),
  ('76cd2a8f-cd2b-431c-9c34-31d885003b8d', 'd0de33f00f8351f7e190d8a2b9ac7880', '1545126053b76aaa21a5d55dee03b91e',
   'High Quality Vinyl Floor Tiles (4sqm Packet)',
   'New vinyls just landed, your floor will thank you

High quality vinyl floor now in stock

For that modern look
Luxury starts from the ground up
Your dream floor is no longer a dream

The price is for one packet.

A packet covers (4 square meters )

We also have the glue in 4 liters and 1 liter

Details: Covers 4 square meters per packet; glue available in 1L and 4L'),
  ('b5537bc8-5ae7-43c1-94a7-dcbb50d0145f', '9e3716d5cb8d7cd663bccb1c64acde20', 'a42750683fde65123293c6778a5eef17',
   '55” Sleek UHD Hisense VIDAA Smart TV with Carton & Receipt',
   '*ITEM NAME:* 55” SLEEK UHD HISENSE VIDAA Original Smart TV with Carton & Receipt 🧾 🔥

*ITEM LOCATION:* Benin

*ITEM SPECIFICATION:*
Carton || Receipt 🧾 || Remote ✅

Brand: Hisense

Details: 55-inch UHD Smart TV, includes carton, receipt, and remote'),
  ('f3dd52dc-2861-46c4-bbbf-eb313866163d', '3e1c1f8c4ee78f7ad4a7df35254eb51a', '0022c7f9b25c56e5257fc1fd6237065e',
   '4.5kva Working Elepaq Generator (10 months old)',
   '*ITEM NAME:* (10 months old) 4.5kva Working Elepaq Generator

*ITEM LOCATION:* Benin

*ITEM SPECIFICATION:* Works perfect✅

Brand: Elepaq

Details: 4.5kva, 10 months old, working'),
  ('c051d41f-9bb8-438d-a193-9eb60c1623ab', '66a1e5a06f39fee9312b01235785f464', '75eb9ed8ab6e0708991c17ae51caf772',
   'Sokanny 5000W Double Cup 2.5L Blender',
   'Double cup 2.5 liters sokanny blender
5000 watts

Brand: Sokanny

Details: 5000 watts, 2.5 liters double cup'),
  ('3ac10195-8063-4e58-a199-46b0cc56095b', 'ef874e612e64e07684c7d7d6467a046c', '75654ae46238f175b4448027eeb839d4',
   'GD Solar fan with 2 bulbs',
   'GD Solar fan with 2 bulbs

Brand: GD

Details: Includes 2 bulbs'),
  ('ddd3b582-4b58-4651-90ca-3658203ea942', '5bfce218e29def864178f7a39adb598b', 'a595496934f637fafffbb0d352b43c1c',
   '3 in 1 Sokany Blender',
   '3 in 1  03072 sokany Blender

Brand: Sokany

Details: 3 in 1'),
  ('84719571-21b6-4db2-8a5e-8721dc3d8e45', '33927cd297069e5defc097f57533e403', '2d9f5c7576c3754e0613da1df94559fa',
   '2 in 1 Hoffman Blender',
   '2 in 1 Hoffman blender. Very good quality

Brand: Hoffman

Details: 2 in 1 blender'),
  ('060a6bee-3440-4ee1-bc1c-f3a860083343', 'c8af1484a9893b011846a963ca772a6d', '35d54a15cfbdc27e3be8a8416123947c',
   'Tornado 6PCS Original Aluminum Set of Pot',
   'TORNADO 6PCS ORIGINAL ALUMINUM SET OF POT
Tornado product

Brand: Tornado

Details: 6 pieces, aluminum'),
  ('b76b55b4-6abb-40eb-829a-03eba52e45f8', 'd710a9e9e22948fa27f7de0722077b81', '6440dc51442f2d2df254dd94ac308c3e',
   '10L Pressure Pot',
   '10L pressure pot

Details: 10L capacity'),
  ('c263bd44-1797-4e49-b721-370d8d07e50d', '1fa21276038853b22f845d6cf0458190', '22158f3047046c2044c5b9ebc41de245',
   'Turkey Stainless Pot Set with Kettle',
   'Turkey stainless pot set comes with kettle

Details: Stainless steel pot set including kettle'),
  ('beba4649-d52a-437e-b8d6-f0ef9309ce8a', 'f39fc58e8afdc061bed732ad8c5d6f3b', 'c3d3d05060667c91e21c9f23771412f0',
   'Mother and Child Decor Sculpture',
   'Mother and child decor

Sculpture To spice up your shelf /console space etc

Details: Sculpture for shelf or console space'),
  ('6fffceee-eaa5-45e5-a308-40f87b627523', 'f39fc58e8afdc061bed732ad8c5d6f3b', 'c3d3d05060667c91e21c9f23771412f0',
   'Mother and Child Decor Sculpture',
   'Mother and child decor

Sculpture To spice up your shelf /console space etc

Details: Sculpture for shelf or console space'),
  ('170d078d-7f4f-482b-ab9e-29398b063058', 'b659d70c02b6d111871b8398fb43ade2', 'bdb894c5f7f63fc487bb9587516da0db',
   'African Mother Sculpture',
   'African mother

(Motherly love )

Sculpture To spice up your shelf /console space etc

Details: Decorative sculpture for shelf or console space'),
  ('7460070f-9dd4-4ea1-b475-2fa565091805', '283b91b7e4a692fb87e6ae8ae0983a3c', 'f36d78f8819198e6b4843ad4737ab2e2',
   'Statement Character Sculpture',
   'Statement sculpture

Unique character sculpture

Perfect decor accessories

Details: Unique character sculpture, decor accessory'),
  ('b5b00792-b8dd-4811-8b42-0f6f31c86e00', '567addf7bac203a303e2245dc7a2a9d1', '206433b9c84f82c1df26acc60b880f4c',
   'Luxury Nordic Decor',
   'Luxury Nordic decor

Sophisticated modern decor

Stunning unique decor piece

Details: Modern, unique decor piece'),
  ('44a1a835-7c20-4349-b341-d3408e5ebcbc', 'c23d9fbb7244658f9c732f7aecb1b495', '9bb3ee32c72a02512c7cdfdd92ff8410',
   'Moonlit Muse Sculpture (Small & Big)',
   'Moonlit muse

Masterpiece of elegance and light

Sculpture that captured beauty with an aura of luxury

The price shown is for the small size.

Details: Two sizes available: Small and Big'),
  ('f838b8d7-628e-4c3b-8292-75963de58979', '6c17c1066ba6b08a8d4bf43fc07421bc', '117eb83a392b3b122bb43d6164e2fa54',
   'Moonlit Muse Sculpture',
   'Moonlit muse

Masterpiece of elegance and light

Sculpture that captured beauty with an aura of luxury'),
  ('2e48540c-9519-4b8d-a2b4-b1992333aadf', 'ff1032e7a5568d2384c52db30555be22', '7f8574903c40927ee49a52e661e81f4b',
   'The Muse Necklace Sculpture (Medium & Big)',
   'The Muse necklace sculpture

Where art meets elegance

Statement piece, comes with the neck piece and sculpture

The price shown is for the medium size.

Details: Statement piece, includes neck piece and sculpture, available in medium and big sizes'),
  ('1f50d0e8-9f10-4fa0-a0a3-233656500cb4', 'c3b48689ef192638534385a0ed9e73d4', '73e5d120ad23930fbeeb6578b1eb674d',
   'Cultural Lady Vintage Sculpture with Bowl',
   'Cultural lady

Vintage sculpture with bowl

Sculpture To spice up your shelf /console space etc

Details: Vintage sculpture with bowl'),
  ('80e46b84-1569-4010-a93f-418a9d18ab51', '6b377ce0200da1fc065b0cab5492985d', '10329cb420a7ff094e5f2aa4012a307e',
   'Unique Shelf / Console Decor',
   'HOME DECOR

Welcome /Smile

Unique shelf /console decor

Every home deserves a piece that speaks i'),
  ('1758183d-01d0-425a-8e03-20cee7aa0a25', 'b8ada1d430381852b7a957d9da8a898b', 'a4b7ca63c8c7c53b52aa545de7f98253',
   'Female Gowns, Beach Wear & Dinner Gowns',
   'Female gown
Available colours: pink and blue

Location: Benin city
Beach wear

Location Benin city
Dinner gown

Location: Benin city

Details: Available in pink and blue

The price shown is for the female gown.'),
  ('1586fbdf-c072-4892-af70-0f955bfe5dff', 'bc49ed035ca17ede5a6b3c81b9169433', 'ad162f20e7c3f573fb166682aa68d313',
   'Beach wear',
   'Beach wear

Location Benin city'),
  ('07db2e02-61b1-459b-9e5a-6204649a6734', 'ee5df23d739fcc35a8306f1c223fd979', 'c7285993bc4e44518026a4d0d1c0218c',
   'Basic Top',
   'Free size Basic top'),
  ('bb4a04b0-b1b8-44df-b7dd-194ab0012ded', '58f2e5c32d2cd63deb8657c3d939e437', 'a97b5c3538496378c4af808c2d6c51f3',
   'Dinner Gown',
   'Dinner gown

Location: Benin city'),
  ('d58ae4df-59fa-454c-939c-13d5463069bf', '2fb40fcfe57db2b576548982e0a7bec4', 'dd31a85e73dd77ddfc56c490737e0cd4',
   'Female Gown (Pink & Blue)',
   'Female gown
Available colours: pink and blue

Location: Benin city

Details: Available in pink and blue'),
  ('10c67e72-a30d-4117-a763-20d7b448cace', 'b2a7cdcac9d1731a0033481990f511e0', 'd325d5b50b88ac3ffdc2f5d0c08a0865',
   'Women''s Wide Leg Trousers & Co-ord Sets',
   'Stylish women''s wide leg trousers and co-ord sets available in various colors including brown and white. Sizes range from 36 to 45, with multiple stock options available.

Details: Sizes 36-45, Wide leg design, Co-ord sets available'),
  ('5c091a72-3216-4d36-9231-723a04871816', 'fb2b75de3016ca72e98688df46b5af2b', '1d529db394c286e68057a640eb3ae396',
   'iPad Pro 2021 11-inch M1 256GB WiFi',
   '🇬🇧 iPad Pro 2021
11 inches
M1 chip
256gb
WiFi only

Brand: Apple

Details: 11 inches, M1 chip, 256GB, WiFi only'),
  ('74b6d6e4-04ee-4cfe-a655-e0200e1ec90d', '3395f1719cc0892b952115a581812159', '283e5f4ab147ac009ba109cfc677a498',
   'Apple iPad Pro 2021 11-inch (M1, 256GB, WiFi)',
   'Apple iPad Pro 2021 11-inch featuring the powerful M1 chip and 256GB storage. This WiFi-only model is available for sale at a competitive price.

Seller note: 🇬🇧 iPad Pro 2021
11 inches
M1 chip
256gb
WiFi only

Brand: Apple

Details: 11-inch display, M1 chip, 256GB storage, WiFi only'),
  ('b9bdd3be-5b5b-4b50-b632-e753065199fe', '40aab64de810df5dd27182717f491dd1', '91e82121639be68cdde70994f7b273b6',
   'African Lady Ornament & Luxury Car Fragrances',
   'Sexy African lady ornament

Midi ornament (not big )

Unique decor piece for center table or shelf

Color available black
Luxury car fragrance

Designed for serious scent lovers

Beautiful minimal design
Whole different vibe

Luxury intelligent car fragrance

Designed for serious scent lovers

Automatic display
Rechargeable
And has car design light

Beautiful minimal design
Whole different vibe

Details: Midi African lady ornament (black); car fragrances (standard, and intelligent rechargeable with light)

The price shown is for the African lady ornament.'),
  ('9347c2cc-baa6-48d6-8a82-33c451779845', '18f451d2d770c0396ab7a56c341663f6', '4fd5fdef2121133be87b10579eb86020',
   'African Lady Mushroom Ornament & Luxury Car Fragrance',
   'Elegant black and gold African lady ornament with a mushroom head design, perfect for center tables or shelves. Also available is a luxury intelligent car fragrance kit with rechargeable automatic display, car design light, and multiple scent options.

Seller note: Sexy African lady ornament

Midi ornament (not big )

Unique decor piece for center table or shelf

Color available black
Luxury car fragrance

Designed for serious scent lovers

Beautiful minimal design
Whole different vibe

Luxury intelligent car fragrance

Designed for serious scent lovers

Automatic display
Rechargeable
And has car design light

Beautiful minimal design
Whole different vibe

Details: Ornament: Black & Gold, Midi size. Car Fragrance: Rechargeable, automatic display, LED light, 3 scent bottles included.'),
  ('a5ccf66c-6d56-42ef-8758-27f6798e2668', '0cb4c0b2810935137cf39c524b20d144', '4e5d48452a6f48d778d1b36d0c5cadad',
   'Luxe Gold Table Lamp & Modern LED Desk Lamps',
   'Elegant and modern table lamps perfect for bedside, home decor, or restaurants. The collection includes a luxury gold tulip lamp with a faceted base and a stylish cordless rechargeable LED desk lamp. Available in gold and white modern designs.

Seller note: Luxe table lamp

Modern design LAMP

Unique and perfect for bedside

luxury Tulip lamp

A touch of elegant glow

Unique decor + touch of multicolor glow

Stylish table lamp

Where design meets warm ambiance

Modern ELEGANT LED DESK LAMP

One touch to power on
Can be used in home for bedside lamp, table decor and also restaurant decor

It’s a cordless luxury lamp (Rechargeable)

AVAILABLE in gold only

Details: Cordless rechargeable LED, gold finish, tulip design, one-touch power'),
  ('484ecf2d-a8ac-41d8-9de4-9fd376625edb', '175eebb62cb861c98a04e5eef9a79a8a', '76aec8da484254ea4ef2a2fae5f6a5b2',
   'Non-breakable World Globe Decor (Pink)',
   'More colors now in stock

Now AVAILABLE in pink

New Globe

Non breakable World globe DECOR.
Perfect as your shelf, Console Table, TV console decor

Diameter: 14cm.

Details: Diameter: 14cm, Pink, Non-breakable'),
  ('b7ae6c56-9dc2-47ce-8458-dee82e1137c1', '538ce4b3313e215e12395657c457e152', '7f0f72ea9ae5dcef5da369665fd70226',
   'Luxury Intelligent Car Fragrance with LED Light',
   'Elevate your driving experience with this luxury intelligent car fragrance designed for serious scent lovers. It features an automatic display, rechargeable battery, and a beautiful minimal design with integrated car design lighting.

Seller note: A detailed explanation on how our car fragrance works ✅ Luxury intelligent car fragrance

Designed for serious scent lovers

Automatic display
Rechargeable
And has car design light

Beautiful minimal design
Whole different vibe

Details: Rechargeable, Automatic display, LED light, Minimal design'),
  ('dcd3bbaf-28ab-4d65-aa47-a39da7097627', '0fc06c0a70ad99986776bdfe048f2a28', 'b921d4458404163d2d6105671cc41eff',
   'Luxury Intelligent Car Fragrance with Light',
   'A detailed explanation on how our car fragrance works ✅ Luxury intelligent car fragrance

Designed for serious scent lovers

Automatic display
Rechargeable
And has car design light

Beautiful minimal design
Whole different vibe

Details: Rechargeable, automatic display, car design light, minimal design'),
  ('1ba07761-235f-4a53-ac6b-c985f04fcb51', '8ee800e5abcc98b9bb3e81e4e0abb2ff', '0f7eba75e11e363012d75d1442bdb186',
   'Sol Body Mist 100ml',
   'Sol Body mist in 4 different fragrance
Best seller for a reason 😍🥰💃🏼💃🏼

Wholesale deals available too
( we have limited slot for this deal🤝)'),
  ('e26f7509-e1f6-4791-96e5-cf1f7e6533d6', '66fc0051b0fb66044c4a852f4ad6d07c', 'c23fa6620a9f515d90a6ca2905241fcd',
   'Jort',
   'Available colors for jort 🇨🇳'),
  ('498b6467-923e-4a63-8fff-a1547fec7981', 'd198166f96ca6e931d82ee3382754047', '1f08a40eeb035cc523284e50e5ed8d53',
   'Unisex  Polo',
   'Quality polo'),
  ('f810ee21-f9f9-4e8f-84f5-cd0fa7a69a9e', '2b6d6bfb024a6cd28ca91d143095de87', '015d4618a06b78100f07237528e44620',
   'Oud Mood Perfume',
   '*OUD MOOD 🖤🔥*

Oud lovers, come and collect! 😮‍💨 Rich, warm and luxurious without breaking the bank.

Details: Rich, warm, luxurious scent'),
  ('777e2421-1591-46b3-8876-7588b8363dad', '7274fa38cb5ca051ff1a42b36f30fcd0', 'a8548c055f5fc8b6df51d3d1cd8dca93',
   'Acer Nitro 5 Laptop RTX 4050 Super i5 12th Gen 16GB RAM 512GB SSD',
   'ACER NITRO 5

Display: 15.6-inch FHD DISPLAY 144HZ
⁠
GPU: NVIDIA RTX 4050 super (6GB DEDICATED)

CPU: INTEL Core i5- 12th gen Processor

STORAGE: 512GB SSD

RAM: 16GB DDR4 RAM

RGB KBD

Brand: Acer

Details: 15.6-inch FHD 144Hz Display, NVIDIA RTX 4050 Super 6GB, Intel Core i5 12th Gen, 512GB SSD, 16GB DDR4 RAM, RGB Keyboard'),
  ('6b4b8524-99de-49ca-84cc-0167fc8222e9', '97dfd69c275a191e667d141a6c4cae88', '1cc8df8e69c82a0e0948755c81d87e96',
   'Alienware M15 R3 Laptop',
   'Alienware M15 R3

Display: 15.6-inch FHD DISPLAY 144HZ
⁠
GPU: NVIDIA RTX 2070 super (8GB DEDICATED)

CPU: INTEL Core i7- 10th gen Processor

STORAGE: 512GB SSD

RAM: 16GB DDR4 RAM

RGB KBD

Brand: Alienware

Details: 15.6-inch FHD 144Hz, RTX 2070 Super 8GB, i7 10th Gen, 512GB SSD, 16GB DDR4 RAM, RGB KBD'),
  ('8c544d7a-a77b-4aca-9a9f-3c46dc750672', 'a185aeb3e5e8bdc6796393fbeb6b1740', '5e17c9652d35a4ae526487d910e36129',
   'Butterfly Earrings',
   '*Butterfly Earrings*🦋✨

Available in different colours and designs.

Details: Available in different colours and designs'),
  ('6c7e9955-cb76-41e3-b2c1-dc4ec7c23ce1', '18e6fcc3131ae69a74203111d981ff1a', '50a9a23a170c566d7582f946c3669845',
   'Floral & Bow Jewellery Sets',
   '🌺 *Floral Jewellery Set*🦋

With leather cord
With chain

Available in different colours and designs.
*Bow Jewellery Set*🌸🎀

With leather cord
With chain

Available in different colours and designs.

Details: Floral and bow sets, each also available with a leather cord or a chain. Multiple colours and designs.

The price shown is for the bow set without cord or chain.'),
  ('285473a9-7db0-4078-8b93-71725bcdd20b', '9c33f7282b4ffae9481fa04b5c2fa8a7', 'c8e767cbaa3f11546b372c04e36eb531',
   'Joggers',
   'Joggers'),
  ('eb85619c-2ecc-42c8-bf04-d5719a38aaf6', 'a5738ad8572850fd7f18de9635ea9218', '8260fe836662b0b3ae68aa5940fe9c1e',
   'Quality Foreign Tote Bags',
   'Available now
Quality foreign tote bags

Please brown is not available

Available colors
White
Pink
Black

Immediate pickup

Details: Colors: White, Pink, Black'),
  ('98c72077-8151-47af-906d-2065c6048746', '6e233cbad741a6ab54b00a2f379d8baa', 'f5d150f0ef9b5baf6b9a677eeb2555b8',
   'High Quality Blazer',
   'High quality blazer

Location: Benin City
Delivery: free'),
  ('0fe608c2-a200-4590-ae6d-6d79580692e9', '8bd33e39e1a33803117e3200490646de', '4b0fbb5c090cd1e2a72d7d131f0528e5',
   'Basic Top & Cooperate Trouser',
   'Basic top and corporate trousers.

The price shown is for the basic top.'),
  ('013ab675-fefb-4592-8078-60d56be60cea', '083b5bbcb9a464c66b429d7893f2921b', '19ea70ba8b1cab37d9dc72a5396315ae',
   'Qissa Series 35ml Unisex Fragrance Collection',
   'Elevate your scent game with the Qissa Series 35ml unisex fragrances. This collection features unique scents including Qissa Pink (floral), Qissa Eclair (gourmand chocolate), Qissa Taskeen (creamy sexy), Qissa Delicious (creamy chocolate), and Qissa Brown (masculine). Available individually or as a combo pack.

35ml qissa series 🔥🔥🔥
Nice and amazing unisex fragrance
Qissa pink (floral fragrance
Qissa eclair (gourmand fragrance chocolate)
Qissa taskeen ( creamy sexy fragrance)
Qissa delicious ( creamy chocolate fragrance)
Qissa brown ( sexy masculine fragrance, lady can rock too)
The price is for one bottle 🛍️

Brand: Qissa

Details: 35ml, Unisex, Eau de Parfum'),
  ('ae9e6037-44b0-4733-bf2f-fa9199a7a2a9', '19f39c828abac7107a1acb1d68a1651b', 'ab83196e7de82d23013c60082113cce1',
   'Elegant Gown (Discounted)',
   'Beautiful gown available at a discounted price. Perfect for special occasions or everyday wear.

Seller note: Gown
Discount price'),
  ('83109af9-2d85-4e70-bbc0-cc9cba37fed0', 'cf6b5ab24bf9add9c4eded4a2c5a408a', 'adf1c75d9833ddf6de4bc0d42cc27002',
   'Brown Leather Shoes (Sizes 38-42)',
   'Stylish brown shoes available in sizes 38, 39, 41, and 42. Perfect for casual or semi-formal wear.

Seller note: Brown 38 - 42

Other colour Sizes: 38, 39, 41, 42'),
  ('ec57cd61-f390-4ec0-9f73-135ce471fba1', '9ed1dee941c9e49f9bf2c1fbe0ee8a19', '961976faaefaf468ee411aed7e86d26e',
   'Women''s Corporate Trousers with Buckle Detail (Assorted Colours)',
   'Quality corporate trousers with a gold buckle detail, for office wear or formal occasions. Available in several colours.'),
  ('a1cac869-3607-425f-a231-2f69e13a98f1', 'b7670bd6117152776badfca7e197234d', 'b8b84805827326bb15abff176728ef98',
   '2-in-1 Glass Top Center Table & Side Stool Set',
   'New 2-in-1 glass center table set featuring a sleek glass top, iron steel frame, and modern wood base. Versatile design allows the two pieces to be used together as a center table or separately as a center table and side stool.

Seller note: New color

2 in 1 glass center table

Made with glass top iron steel and modern wood

2 in 1 can be used together or used as center table and side stool

Details: Glass top, iron steel frame, modern wood base, 2-in-1 convertible design'),
  ('3680a0e3-ec0e-4a95-a79a-9074b5eea01f', '7f843b7c6f8fd574d74fdf3cda4471f4', '191e3750d56535cd61c0cd34591c0bc4',
   '2-in-1 Nordic Design Center Table Set (2 Pieces)',
   'Elevate your living space with this unique 2-in-1 Nordic design center table set. Featuring a modern dark wood finish and sleek black hairpin legs, this luxury styling set includes two nesting tables perfect for contemporary homes.

Seller note: MODERN DESIGN

2 in 1 Nordic design center table

Unique luxury styling for your space

(2 as seen )

Details: 2-piece set, dark wood finish, black hairpin legs, Nordic style'),
  ('aab89f5d-677d-4fb1-8a2e-9f7ff33751dc', '45dd6269efbca380826ccdfd4e6104e4', '6566b9f9df3f23bf51bfa7d54affa04e',
   '2-in-1 Nordic Design Coffee Table Set (Walnut & Light Wood)',
   'Elevate your living space with this unique 2-in-1 Nordic design center table set. Featuring a modern, organic shape with a rich walnut finish and sleek black metal legs, this luxury styling piece is perfect for contemporary homes. The set includes two nesting tables as seen in the photos.

Seller note: MODERN DESIGN

2 in 1 Nordic design center table

Unique luxury styling for your space

(2 as seen )

Details: 2-piece set, Nordic style, walnut and light wood finish, black metal legs'),
  ('c974be10-7a98-421c-9e2d-1dbf0edaf615', 'ecc0d32d48d43c331df821b8547ee870', '847fa44cea349ab7040dd240d38feb19',
   'Luxury Glass Top Center Table & Side Stool Set',
   'Elevate your living room with this new luxury boxed center table and matching side stool. Crafted with a sleek glass top, sturdy iron steel frame, and modern wood accents, this set is designed to anchor your space in quiet luxury. Buy the center table and get the side stool absolutely free.

Buy center table get side stool free 😁

New Luxury boxed center table

Made with glass top iron steel and modern wood

Designed to anchor your living room in quiet luxury

both center table and side stool

Details: Glass top, iron steel frame, modern wood finish, includes free side stool'),
  ('c017a392-f8a4-410a-982e-fd4a2cca6acb', 'fe92ef8b9cda746453155c665f2ca90d', 'e38272e08fc39e7ac077e7c1aab483a4',
   'Luxe Beaded Vase Decor with Tassel',
   'A refined and effortlessly chic decorative vase featuring a white ceramic base with a central cutout and a textured silver-grey finish. It is elegantly adorned with a string of wooden and gold beads and a natural jute tassel, making it perfect for shelves, consoles, or center tables.

Seller note: Luxe vase decor

Unique shelf /console decor

Refined and effortlessly chic perfect for your shelf center table etc

Wooden bead

Details: Material: Ceramic, Beads, Jute; Style: Modern, Luxe'),
  ('e6f414e6-7181-4127-bb9b-c20891f553ee', '819087170c323e8c132cae6aaf8a1b68', 'c711d42cd9d8ea339a4cc8cc977ac5e2',
   'Modern Finger Sculpture Decorative Figurine (Black, White & Gold)',
   'Elevate your interior decor with this unique finger sculpture that perfectly blends art with meaning. This stylish figurine is ideal for a console shelf, desk, or display area, available in striking black, white, and gold finishes.

Seller note: Finger sculpture

More than decor, where art meets meaning

Spicy figurine for console shelf
Etc

Available in color seen

Details: Material: Resin/Plastic; Colors: Black, White, Gold; Type: Hand/Finger Sculpture'),
  ('c8215900-d85e-4930-b0a1-7093042a0a54', '777941998e31408b511f93c896015a8a', 'd5bb52cd5010bfd584f237e9e2d358c8',
   'Family Bond Decor Sculpture (Black & White)',
   'Elegant family bond decor sculpture featuring stylized figures with silver heads, symbolizing love, unity, and togetherness. Available in black and white finishes, this piece is perfect for a center table, shelf, or as a thoughtful gift.

Seller note: Family bond decor

Beautiful representation of love unity and togetherness

This elegant sculpture is perfect for center table, shelf etc

Details: Material: Resin/Stone, Colors: Black & White, Style: Modern Abstract'),
  ('cc1ad9a9-9845-4775-8cae-0d777ae6d93f', 'b7b7e4bd75e6ac02f6783b7a5314431e', '1e12f28c7af9cd539ff51d6fbf4c2e4c',
   'Golden Fortune Dice Sculpture Set (Nordic Decor)',
   'Luxurious golden dice sculptures designed as unique Nordic decor pieces. Available as a set of 3 or a set of 2 (big and small). A stunning artisan favorite that adds a touch of luxury to any space.

Seller note: Golden fortune Dice'),
  ('dfe8420e-1733-463a-8a28-62da7f6d7680', '2ebc8f8b1b899d5e8d76f8faf1e6b1e0', '24d9bc670e83a06d8c372aa5c2856141',
   'iPhone Air 256GB (eSIM Locked)',
   'Selling an iPhone Air with 256GB storage. Please note that this unit is eSIM locked.

Seller note: iPhone air
Esim locked 
256gb

Brand: Apple

Details: 256GB Storage, eSIM Locked'),
  ('eaefe4cf-aea3-4f72-8270-b6ab8e849dd1', '644e825ba690888e87ec8697108fbe97', '564dfb54785023483ce12bd9e55a49b2',
   'Beauty Combo: Body Mist, Perfume & Whitening Cream',
   'A complete beauty bundle featuring a 100ml Vanilla Crush body mist, a bottle of Genie''s Valentinho perfume, and a tube of TJS Ultra Dry Whitening cream. All items are presented in their original packaging, perfect for a personal care routine or as a gift set.

Brand: Mixed Brands

Details: Includes 100ml Vanilla Crush Body Mist, Genie''s Valentinho Perfume, and TJS Ultra Dry Whitening Cream'),
  ('e3b45868-102f-4b00-8647-496469db0a41', '25fc1802336553da6e0d0b5a791c12a1', '8de919b395ec0771968c3f5bfe464a51',
   'Personal Care Combo: Perfume, Body Care & Deodorant',
   'A complete personal care combo featuring a 0.6 FL OZ luxury perfume, a yellow body care product, and a TAB Ultra Dry deodorant. Available for immediate pickup.

Brand: TAB

Details: Combo set including 0.6 FL OZ perfume, body care item, and TAB Ultra Dry deodorant'),
  ('0c3eb443-8190-44b8-989b-7f1d9b27219d', 'f2505baeb0fd2256352ca5353146a248', '003587ddcc66b1394ef935c2eca42948',
   'Women''s Knot-Strap Block Heel Slippers (Nude)',
   'Female slippers with a knotted strap and low block heel.

Location: Benin City'),
  ('64bf23ef-77de-4fb5-82ee-33f48ceb60e8', '72b75bfe495244101136065bda048aaa', '72b75bfe495244101136065bda048aaa',
   'Women''s Monogram Handbags with Box (Assorted Styles)',
   'Comes boxed.'),
  ('555cc860-58b7-45e0-aa0a-a4fe03639ad3', '698a911b8ad593328fe7ea6612484934', 'f4f1f13c8289ac1b1ee0ff176b56fc60',
   'Women''s Tote Bag with Scarf Bow (Cream)',
   'Women''s tote bag with a scarf bow.

Latest trends 🔥🔥🔥🔥'),
  ('46e16dfe-d4cd-4d43-bda0-48801515c9af', '0871da4e022cda85cfcf8946ad114db0', '8c4d7037c49e932be082a413d985559d',
   'Poedagar leather',
   'Poedagar leather watch.'),
  ('347b7be0-c28f-4b67-9c7b-bcf16cba0eb9', 'e8b714e6857f767ff35e003b9d22851c', 'e8b714e6857f767ff35e003b9d22851c',
   'BIOAQUA Fruit Extract Face Sheet Masks (Assorted)',
   'BIOAQUA face sheet masks in honey, cucumber, avocado, aloe vera, blueberry and pomegranate. The price is for one mask.'),
  ('249e88a5-2608-4d51-9581-ee866952bf68', '4840371009cc672c906fd9dac9128e51', '1bac0f8d68518ce63c7f8fc51f8a44a8',
   'Men''s Drip Slides (Size 45)',
   'Available in size 45💯💯

Details: size 45'),
  ('0aaec570-8287-4b47-b2aa-85586013904b', '87c52e2b39b5f66cf099f405ea0746e0', '87c52e2b39b5f66cf099f405ea0746e0',
   'Star-Print Wide-Leg Joggers (Ash)',
   'Star-print wide-leg joggers in ash.'),
  ('29f2a239-c6af-4eee-ace7-4e2ff3c76867', '2f7b01af279a80e7cc36da8648b8809e', '2f7b01af279a80e7cc36da8648b8809e',
   'Star-Print Wide-Leg Joggers (Black)',
   'Star-print wide-leg joggers in black.'),
  ('5f417e34-12fc-4ee5-8924-a6926438d7e2', '48ab55de90e42d4a188c5eb7ebebff8e', 'd277fb25ea85828fdc09d5ab581568fb',
   'Women''s Wide-Leg Sweatpants (Black)',
   'Women''s wide-leg sweatpants in black.'),
  ('2fe039d8-ecad-45ef-bee9-b5c8d13b9bb6', '28a9faf3fc1ee7fb38d5a3c7945e0d07', '28a9faf3fc1ee7fb38d5a3c7945e0d07',
   'Women''s Monogram Satchel Bags with Charm (Boxed)',
   'Comes boxed.'),
  ('1546678b-f729-4578-86d7-903bb8115437', '72b75bfe495244101136065bda048aaa', '72b75bfe495244101136065bda048aaa',
   'Women''s Quilted Flap Bags (Assorted Colours, Boxed)',
   'Comes boxed.'),
  ('dd7bec3f-8c45-4d0d-90d3-bca7ee5d1185', 'da9d5bfaaf426fc5eddd7d56ff47c505', 'd695115f1dda428604df9a6af269285f',
   'OCX Africa 2026 Event Post (Not a Product)',
   'Quality physical AI stuffs happening at OCX’ Africa 26 by Eclipse Foundation - you guys should join for the main and final session tomorrow.

Here’s link to register; join wait list on the website but then walk-in to the venue tomorrow.

I believe they’ve got space for about 20 more persons.

Link: https://eclipse.idloom.events/ocx-africa-2026

Address: The Zone, Gbagada Expressway, Nigeria
Gbagada Expressway, Lagos, Nigeria

Come with your PC!'),
  ('5db2e132-9aaf-4f54-9b70-20fb49a3fe37', 'e703392206400b2f0b5b3abdb7a30b2b', '6f890e3703f983b791d0ef0cc8a8b56f',
   'Luxury',
   'Luxury

Ages 2 to 12'),
  ('e1eea58e-4f12-496d-96a4-87f68932e193', '95d705597f9a5d392f9afb5d96bb9d24', '95d705597f9a5d392f9afb5d96bb9d24',
   'Crossbody Messenger Bag (Black, Grey, Blue, Green)',
   'Crossbody messenger bag in black, grey, blue or green.'),
  ('5fdf6040-8c01-490d-83e9-2ad246463190', '36bae84a114f1dcf1ca783852ace12f0', '36bae84a114f1dcf1ca783852ace12f0',
   'Women''s Printed Halter Bodycon Mini Dress (Blue)',
   'Printed halter bodycon mini dress in blue and white. Promo 🇨🇳'),
  ('6d2bfb99-bf3f-452f-af1d-360505ac7a0f', '69d684725fd35515931d5f6be9159297', '69d684725fd35515931d5f6be9159297',
   'Women''s Slingback Heels and Woven Mules (Sizes 37-42)',
   'Sizes 37 to 42.'),
  ('203fd0bf-dc5c-45ee-9c6e-427867fbb02f', '30b882ca9f5d17c12244d9e7cf94f647', '30b882ca9f5d17c12244d9e7cf94f647',
   'Women''s Long-Sleeve Fitted Top (Assorted Colours)',
   'Long-sleeve fitted top in assorted colours (no yellow) 🇨🇳'),
  ('2ad1ad90-e052-4a4f-a11c-a90f06526539', '73147e1073639fafd31506cbe6762a37', '73147e1073639fafd31506cbe6762a37',
   'Women''s Seamless Stretch Shorts (Assorted Colours)',
   'Stretch shorts in assorted colours. The price is for one piece; also sold by the dozen (12 pieces).'),
  ('9ee1fdc2-c565-4417-bb12-d49d5edca8a0', '0655902085c42425e6e763e1adc1b0c9', '856f358299b97af2038c67485ff04239',
   'Real Madrid Football Jersey (Medium)',
   'Medium size'),
  ('dcb90836-4f31-4a1d-9cbc-8f7237896c11', '2511e4e41e6d42bd0e9a5556226d3a8e', 'e440d83d9d140ae2c9a962fd0f99d922',
   'Men''s Camo Boxer Shorts (Single)',
   'The price is for one piece.'),
  ('f1c463ce-12a5-4852-b361-6a3060d52301', '6cf239b564edafca3be956f9e65e3e99', '5a741d93d73a2ef2265a2c7e9de80bf2',
   'Women''s Lace Panties (Pack of 12)',
   'Pack of 12 (one dozen).'),
  ('e1be7ee7-7ea2-497b-ae1c-64b4a5f87c39', '508bfacb24ef44d5c3289ed02d525f1c', '23b8d7ab9c2a48a6a758fa262d4152e9',
   'Women''s Lace Briefs (Pack of 12, Assorted Colours)',
   'Pack of 12 (one dozen). Colours are assorted; no colour selection.'),
  ('0b9d999a-f107-407f-9c8a-f73cfaf43afa', '5b8cc7187dc2509090d1b5245a54d573', '93b2d14f4cf284704bd73288b2eeabb7',
   'Girls'' Butterfly-Back Bralettes (Pack of 12)',
   'Pack of 12 (one dozen), for children.'),
  ('e9acf9d5-ad6d-47c3-9e61-a47db6fff219', '72069e92c96055758fe3fee51208882c', 'a4432a304fe2eb16f4116aa9a7e55e3b',
   'Dozen Half. color''s yellow pink green red black blue🔵',
   'Get your hands on a fresh dozen of Halfs in vibrant yellow, pink, green, red, black, and blue. These brand-new items are ready to ship to you anywhere in Nigeria, ensuring you receive exactly what you paid for. Grab yours now before they sell out!'),
  ('283236b7-fcc6-45e1-8ee3-89ee08a67b9c', '80f320483ba26061c17d4080eadb581b', 'e6d5cce6ebe1cafcea47cd6e93116e66',
   'Women''s Lace Criss-Cross Panties (Pack of 12)',
   'Pack of 12 (one dozen).'),
  ('0e1f9a26-5576-48e7-9b21-80b22d567dce', 'a69ce8170d82965a3cffe569bfe899ee', 'ab236d269c64e89d4e26cc6531a49d5d',
   'Women''s Cotton Panties (Pack of 12)',
   'Pack of 12 (one dozen).'),
  ('f58b9b2e-e4b1-41b3-8f01-558b3bbd3673', '2160feabfbcb86249cf440407a90ace6', 'd325f5acedf5dd75ae2de40e51688f4e',
   'Women''s Seamless Mesh Panties (Pack of 12)',
   'Pack of 12 (one dozen).'),
  ('339f84d6-a749-4671-bf27-087f4d2a01e8', 'f0ecf4659c6729f972484259026ed48c', '557676abf06d9c7c740828fb654d3ec7',
   'Women''s Seamless Angel Panties (Pack of 12)',
   'Pack of 12 (one dozen).'),
  ('9f4279e4-e885-4f35-a0aa-cb9b48e8a0a4', '0b8af5007d5492f4b9c6960e273c62b5', '297cc6b514a6d8f2b9185b07270b0ffb',
   'Women''s Lace-Trim Panties (Pack of 12)',
   'Pack of 12 (one dozen).'),
  ('3b209694-1212-4277-9e58-3f69063ba707', '7d8afc4a494be428cc6683c18f771ce6', 'cb05c2d9656ec58a94003b3af6c4fe8e',
   'Women''s High-Waist Panties (Pack of 12)',
   'Pack of 12 (one dozen). No colour selection.'),
  ('c9b5a322-44fd-4b45-8403-58b47a0b3934', 'b1beae05c6f2a43bac48a01c23a716bc', '82296663ba3a130eb1c60d43d2c1d017',
   'Louis Vuitton Rhinestone Mini Handbag (Boxed)',
   'Comes boxed.'),
  ('e8e78453-b90c-4d2a-bd5c-bc77c1a73414', '43338f55c677ba407d334c01c0b6e2a9', '802806d91543cbede3d20a05093da018',
   'Adult night pyjamas',
   'Upgrade your sleep routine with these premium new adult night pyjamas, designed for ultimate comfort and style. Available now in Nigeria, this set offers a luxurious feel that keeps you cool and relaxed all night long.'),
  ('4ed44bf6-3ff0-41b5-9827-042a88d00ba5', 'ea0068d6f890dd9b3088c86d272920dc', 'd6572c561097f8605014d4bff693e4ce',
   'Luxury or nothing , premium gowns',
   'Elevate your style with this brand-new "Luxury or Nothing" piece, designed to make a bold statement. This high-quality item is ready for immediate delivery anywhere in Nigeria, ensuring you get authentic luxury without the wait.'),
  ('00cfbf35-dad5-44fc-a710-9b463a624097', 'bac815c4549e85647fd15c70606620ef', '86c6155a62e529e02d18e37fd2566723',
   'New in 2 piece 🇨🇳',
   'Elevate your style with this brand new 2-piece set, offering a chic and versatile look perfect for any occasion. This high-quality fashion piece is ready for immediate delivery anywhere in Nigeria. Grab yours now to enjoy fresh, trend-setting apparel without the wait.'),
  ('009b4496-e07b-4598-965a-03085f285cc5', 'f3ca3454b4d4f39fcf45d667c9def016', '6ef6100c73505e2c7347dacdcd378413',
   'Women''s Striped Polo Bodycon Midi Dress',
   'Black pink brown black 🇨🇳'),
  ('70c2f162-7652-4d3b-9d3b-a6395d33331e', '6c3d5c485e388db8a02a3aa8737d10f9', '86c6155a62e529e02d18e37fd2566723',
   'New in 2 piece 🇨🇳',
   'Upgrade your wardrobe with this brand-new 2-piece set, featuring premium quality fabric that offers both comfort and style. It is ready for immediate delivery anywhere in Nigeria. Grab yours today and elevate your look with this fresh arrival.'),
  ('c4af64d8-96ec-43fb-8b75-b6dca060fe1d', 'ddfe88059b67014291e67c4ed7f6f2fe', '863fe21d1f23d1c6d7d86975be91037c',
   'Women''s Batwing Ring-Detail Maxi Dress',
   'Best seller restocked

🇨🇳'),
  ('df84b50d-ebfb-43bd-bd0d-33327ed13566', '89d044c0e32a95451161f6630f9d9e3a', '9e70b266a4516ac4968c8ca5e9e4fde5',
   '👑💞 perfume combo',
   'Elevate your fragrance collection with this premium perfume combo, perfectly curated to leave a lasting impression. This brand-new set is ready to ship anywhere in Nigeria, offering you luxurious scents.'),
  ('74616325-0f9b-4179-85a4-d8ec5f95d095', 'f58080f2d807c74a46b104c2e1417fb4', 'a84aba57f3275840409e672630497e01',
   'Victoria''s Secret Bombshell Perfume and Coconut Body Mist Combo',
   'The price covers both items 🛍️🔥'),
  ('320e9343-7d28-4642-878c-c8f366dba0e0', '07d663cbbebf4b637485c9b552494f05', 'e131292c83e8044f7f2027c3e172077d',
   'Men''s Baggy Denim Shorts (30-36)',
   'Men''s baggy denim shorts, sizes 30 to 36.'),
  ('3ae0ee23-714e-4cf2-a560-69f4f8faa805', 'a9152fa3b5a1adac049682b40992cd74', '8795d15a64b6ad06123fe0278ce8de36',
   'Quality perfume combo',
   'Elevate your daily routine with this brand-new quality perfume set, designed to leave a lasting and sophisticated impression. This authentic collection is ready for immediate delivery anywhere in Nigeria, ensuring you receive premium fragrance without the wait.'),
  ('824e4032-b6dc-478b-87bf-d57b16b4c750', 'da235d997f8f2361d002a3073c58273b', 'a04d4b07259dadd96c8cee4dd12a0bc2',
   'Women''s Platform Wedge Slides (37-41, Boxed)',
   'Available now in sizes 37 to 41. Comes boxed.'),
  ('14f43d08-baed-472b-aebc-bc11eac0ea36', 'cd6a7f7a809662646c63ce28862e59e0', '83a8510393d245cff4e1be37d8a341dd',
   'Women''s Leaf-Strap Heeled Sandals (37-41)',
   'Available now in sizes 37 to 41.'),
  ('49740c22-a327-4356-bc0f-09b0194a791e', '8663a9e9d1ad69813c01d4279e57a906', '810d9485b2084d991b40ea29d2baac91',
   'Women''s Ankle-Strap Stiletto Sandals (37-41)',
   'Sizes 37 to 41.'),
  ('d0c0401c-ed27-410b-b832-b096b7ec23a6', '8663a9e9d1ad69813c01d4279e57a906', '4439970335d51ba63778e8d2e77f025b',
   'Women''s Strappy Heeled Sandals (37-41)',
   'Sizes 37 to 41.'),
  ('e4e57635-e9a1-4afc-8380-5468c4274cf1', '8663a9e9d1ad69813c01d4279e57a906', 'fc6f5aaef42f7faab965308ccdb2c7c8',
   'Women''s Strappy Stiletto Sandals (37-41)',
   'Sizes 37 to 41.'),
  ('86580c6f-79c0-497d-bfdc-2b0f6ed74ea8', '807cbe47c86dce07ba7e573abf996b9d', '7884a77802a932d82bb670e6b0cd2759',
   'Women''s Two-Tone Pointed Slingback Flats (39-42)',
   'Sizes 39 to 42.'),
  ('49a13924-baca-413d-8416-e42a3da9fecf', '9d4038e99ea05fe1c32ff40448347869', '3152e38e0e304d81045ad027804e6f02',
   'Bluetooth Selfie Stick Tripod',
   'Bluetooth selfie stick with tripod stand.'),
  ('0d0b7ff1-ca7b-4b44-b42c-1fddb1e788f0', 'ae6606f03b13734742b606d11a2a541f', '132e8a69bfef0016738a03e381f93214',
   'Women''s 2-in-1 Quilted Handbag Set (Assorted Colours)',
   '2-in-1 quilted handbag set.'),
  ('a2803c63-95b1-412f-8f91-c45c0c79f154', '24162e52831bbec5a2665a578bf1e6ac', '723ecd3599a06fba1bd730c514c3da2e',
   'Monogram Crossbody Bags with Coloured Trim (Boxed)',
   'Comes boxed.'),
  ('8cb5105a-3b37-4611-94f4-0c5b0192ac33', '24162e52831bbec5a2665a578bf1e6ac', '472211bd62805925ab78d893ee243080',
   'Monogram Chain Wallet Bags (Boxed)',
   'Comes boxed.'),
  ('b1660133-31f9-4fd7-86ec-2087a5d07771', 'b680f52bfbfc82e3be5b26c1e375671c', '427e1ea1ddda790cdf192a06084e745b',
   'Women''s Mini Box Bags with Chain (Assorted Colours, Boxed)',
   'Comes boxed.'),
  ('7f3ba955-3a40-44a8-9c74-b1ebe310d6c7', '3b9d2499df140e09bb5e374eb407f7dc', 'ff52bfa0fdc9d3b268a21f7b127f0206',
   'Women''s Pouch Clutch Bags (Gold, Black, Silver, Boxed)',
   'Comes boxed.'),
  ('a5fbad38-1e03-4874-8bbe-7fe03ab6f5c1', '28a9faf3fc1ee7fb38d5a3c7945e0d07', '54de7c335ad2bf7c9c8e37b9e72c7a41',
   'Women''s Ring-Handle Shoulder Bags (Assorted Colours, Boxed)',
   'Comes boxed.'),
  ('5bc24605-205a-463e-af67-c464f3cf1fce', '1fc97f7f88e298f4e01db75c22ab6662', '7b4a65ba0338172632806745e015da0b',
   'Women''s 2-in-1 Top-Handle Bag Set (Assorted Colours)',
   '2-in-1 top-handle bag set.'),
  ('12422af6-7503-450c-8f18-2953b057afcf', 'bc49d6c4e1c2c2b64e84d7c021d45379', 'cacffa7539153d88c1a8af4788d87bfc',
   'Orange Monogram Duffel Bag and Backpack',
   'Duffel bag and backpack, sold separately. The price is for one piece.'),
  ('e112acd5-e2d3-48da-9b71-0710a886abbe', 'd8ce7e725381f5f555a7e56e18b6f400', '3376daf0431e75ae20a2f9281a6b2af3',
   'Women''s Halter Neck Playsuit (Black, Red, Yellow)',
   'Ikweji 🇨🇳'),
  ('d7d9c71b-37cc-4871-acca-706d8e13bd11', '19141063558a91b2c8cd2e62c01a2d68', '3ff689d225995de7ab3ae34f65e1a1d4',
   'Women''s Two-Piece Sets and Bodysuits (Assorted Styles)',
   'Promo 🇨🇳☝️ The price is for one piece.'),
  ('1a139840-7fd2-4788-8ca7-fac63b3e3001', 'b0816091c6a1cdbce0a87b2ad794b41c', '0b6dc04678541abddb3ec686fe8afccb',
   'Women''s Denim Jackets and Wide-Leg Jeans (Assorted)',
   'Denim jackets and wide-leg jeans. The price is for one piece ☝️'),
  ('7864dff6-9b27-4fcd-9bb1-e8fa248718b2', '0fee0da9367e3c02c1d2f63ce46eb841', '28df0a620b2e87d02dc6185f1f1afe18',
   'Women''s Mini Quilted Handbags',
   'Mini quilted handbags.'),
  ('1bf16d14-3b27-4da6-8811-c99705095185', '3b9d2499df140e09bb5e374eb407f7dc', 'c0282d27b74b4289c8096afe28f21f9c',
   'Women''s Tote Bag with Pouch (Purple, Boxed)',
   'Comes boxed.'),
  ('a3751e76-713e-4fa8-bb3f-6691729d8362', '3b9d2499df140e09bb5e374eb407f7dc', '1ab3fc05d7966cda6db0f59e5cf458d9',
   'Monogram Tote Bags with Charm (Boxed)',
   'Comes boxed.'),
  ('890e8619-62db-45a4-ae95-affaa5fb9a2c', '4fe260ecbbbc29fdfcbdbd4a24fb96f0', '7b4a65ba0338172632806745e015da0b',
   'Women''s 2-in-1 Top-Handle Bag Set (Assorted Colours)',
   '2-in-1 top-handle bag set.'),
  ('80692b10-23e8-4b83-8be9-67bf2ea571c1', '8bbccafdf0aff3234f9e5aa0e36d015c', 'fc54e1e18429b32f1445ed99ef876450',
   'Graphic Slogan T-Shirt (Red, White, Black, Pink, Brown)',
   'Red, white, Black, pink, brown'),
  ('dbd90879-d82e-41d6-9908-1504f30a3fdd', '6164769c3b8b2f165d18bc743f860800', 'd58321c4841404937cad07c5bd0c03c0',
   'Women''s Rectangular Stainless Steel Wristwatch',
   'For ladies'),
  ('8b7b0d4e-8ece-4a9f-8647-0fba51191690', 'a39b776fa8d81bf6c35ed07573afa8c8', '0860c14bea510ecccc4376150bd45e6d',
   'Women''s 4-in-1 Pyjama Set with Bonnet (Assorted Prints)',
   'Pyjama sets in assorted prints, available as a 4-in-1 set (with bonnet) or a 3-in-1 set.'),
  ('53361f07-d386-416c-91e9-288c221f3b21', '8f88c2452ca30f093d56fc12221d6cbd', 'ab6402b14542aa8038c01a55e0394518',
   'Women''s Chunky Sneakers (Sizes 38-42)',
   'Several designs in sizes 38 to 43.'),
  ('0662b39c-61ed-4fdc-9442-56c927ae832c', '5982f337d82650449c5d7f6657029fd5', '101bbfb725d5c1c657ae86378c7d1049',
   'Chunky Sneakers (Sizes 38-47)',
   'Several designs in sizes 38 to 42, and one in sizes 42 to 47. The price shown is for the 42 to 47 design.'),
  ('d457cb4b-1878-4912-a683-752691ae537b', '1ca8c846959a781d00a82311a5ca51b7', 'db28538d55d7cfeeed6fa4fbcdf49fc5',
   'Women''s T-Shirt and Midi Skirt Set with Leopard Trim (Blue, Brown, Wine, Navy)',
   'Landed

🇨🇳'),
  ('31e6172b-f026-43d5-800a-76898c0b8766', 'a0bae2e88aca2a8670a6ee984b3401bf', '4138db0b0efa2b89dc1e830a80fb69db',
   'Women''s Embellished Top and Leopard Print Trousers Set',
   'Brown white black'),
  ('49880413-573e-4b7b-b175-abe6819d0187', '459e992b6e965b0aab4f8267591273a1', '027e0de6006b659dea69167ba48d6fcb',
   'Women''s Striped Knit Top and Midi Skirt Set (Pink, Brown, Navy)',
   'Available in colors

🇨🇳'),
  ('7c897239-86a5-40d1-b2ba-dc257a08cc69', '5d06321d5545c07cc1c329bb72a261a2', '7ad446e81b297133592fe81d09bd4b76',
   'Women''s Monogram Print Shirt and Trousers Set (Blue, Black, Wine, Brown, Pink)',
   'Best seller restocked 🇨🇳'),
  ('1e2f45ac-0545-4f97-81c3-3f69950576d4', 'dce70c00f23c6a1f3c74da7c8a9c12cc', 'fb65efc49e3113a094f289636396f171',
   'Women''s Oversized Shirt and Wide-Leg Trousers Set (Olive Green)',
   'Very calm color 🇨🇳'),
  ('a59561cc-f688-443b-8cfd-729293f544b9', '2a442f44e8b5c25e5ea48319a235b686', '2b6dbdc52573e34202486336bcd18240',
   'Women''s Colour-Block Polo Bodycon Dress (Pink and White)',
   'Available in colors 🇨🇳'),
  ('6cb94cdc-88ad-4389-883e-9a621435acbe', '459e992b6e965b0aab4f8267591273a1', '713b6659abb61c167740deaf4e80e404',
   'Women''s Striped Polo Bodycon Midi Dress (Brown, Red and White)',
   'Available in colors

🇨🇳'),
  ('fce8caf7-4bca-4e19-8d49-2dd0f3f18499', 'b8ad5f1ba0fde98fafec70a08aec2241', '110a4d0967636edabd90a8c7d2f13506',
   'Women''s 2-in-1 Quilted Mini Flap Bag Set (Assorted Colours)',
   '2-in-1 quilted mini flap bag set.'),
  ('43b00fd4-5b4b-4146-bdb3-3fece8c0e878', 'e450742b120191dc6630ec28749d1ddf', 'ce296c1265794c5c06987a8857ba0e42',
   'Women''s Box Bags with Chain (Assorted Colours, Boxed)',
   'Comes boxed.'),
  ('b5849891-9461-4a04-b88a-5cddcbeb33d9', '6795120166a7d5195d5c9287081aa2ae', '3747243944c25a5010117df3f051798c',
   'Women''s Quilted Pillow Bags (Assorted Colours, Boxed)',
   'Comes boxed.'),
  ('85031c16-f373-410c-afdc-92740e943480', '31fbaa9de985401636470a8ced806428', 'e1fb36e214c572c6097aba5934be02ee',
   'Arabian Perfume Set (2 Pieces)',
   'Arabian Perfume Set (2 Pieces)'),
  ('7598f852-1d5d-4c42-b8de-1ee634aa2b71', 'f3dea60c1b6f6310c5d191110caeea68', '75f98c366d8cf23a5e8c47e1e823190b',
   'Quality bucket bag with cherry pendant design',
   'Quality bucket bag with cherry pendant design

Benin city'),
  ('4f59d3f0-bbd7-4892-bea6-bb5a41915d2e', 'e450742b120191dc6630ec28749d1ddf', '20daa11aa59e7d51864a49e924ce9dd3',
   'Women''s Vanity Box Bags with Strap (Assorted Colours, Boxed)',
   'Comes boxed.'),
  ('3778fb6a-3af4-4139-927e-c741ae482de7', 'e450742b120191dc6630ec28749d1ddf', 'f178a7b957c6b233c4ed13b9247b47dd',
   'Women''s Embossed Monogram Top-Handle Bags (Assorted Colours, Boxed)',
   'Comes boxed.'),
  ('7114b91a-b148-4dd2-a9d1-81dc8177d214', 'edf4189d0fe58c00aa56c27b54fffe5f', '7f6d716b0eb141d4fc1fd0b4994aad26',
   'Women''s Halter Capri Jumpsuit (Navy)',
   'Ikweji 🇨🇳'),
  ('e143b85d-2e33-4a5c-8286-bc5d8220c847', 'cee6fc51309199aa46f16068d80826c9', '5cb5f8f09330677c5e2fec00cccfa3a6',
   'Women''s Ruched Corset Maxi Dress (White, Wine)',
   'Luxury

🇨🇳'),
  ('4702d81b-0743-4498-bf3e-6cca55429dd3', '389771470af5ae3b10169eca6496f621', 'aa18254306c1802915c0bb5fb8742f1b',
   'Women''s Pouch Clutch Bags (Assorted Colours, Boxed)',
   'Comes boxed.'),
  ('f1d50073-c4ba-4619-a76d-eba52be35131', '73a3794270af79584c148a21b3f6308a', 'cbbf879a86f92e6abc70880e0135c2d5',
   'Kayali 5-in-1 Perfume Set',
   'Kayali 5-in-1 perfume set described as a blast.

Brand: Kayali

Details: 5-in-1 set'),
  ('0759c8d7-ec8d-46b8-8132-2c58024bc64d', '3b4be2ea7c7297e538a1f2381c690d26', 'd7ff289a26df57a722c428a96acd021c',
   'Women''s Buckle Top-Handle Bags (Assorted Colours)',
   'Big girls rush now o🔥'),
  ('fbddb06e-e67a-4cf0-8fa3-326974cf5f44', 'af2f99510540d429fa3686a56238d04a', 'f94e61f8b4ff03367e6b40d81672a11e',
   'Women''s Quilted Top-Handle Flap Bags (Pink, Red, Gold)',
   'Women''s Quilted Top-Handle Flap Bags (Pink, Red, Gold)'),
  ('0ade6122-3088-479e-a925-26dcb55aeb4a', 'b55d032402cdbe0c6bc7be2f5166c806', '7609e0b2160cedf80bbbae8e71a09155',
   'Women''s Buckle Crossbody Bag (Pink)',
   'Women''s Buckle Crossbody Bag (Pink)'),
  ('0abe500b-abf4-45bf-932c-228de4587fc1', '8d4703f047ee3d2127fa0f47d62e8091', '7b002dc10632b5f78a5727b3a70438ff',
   'Women''s Padded Backpack with Charm (Black, Silver)',
   'Also in silver'),
  ('502a1abe-5342-43a0-a960-e557eafe02d5', 'af2f99510540d429fa3686a56238d04a', '87625a92af9fb52d2bcac93bbb0d673a',
   'Women''s Cherry Print Tote Bag',
   'Women''s Cherry Print Tote Bag'),
  ('73fdc51f-638c-477a-afca-736df4b0c513', '4d7236604ffd85aa7161edb4c1862d99', '0977bb063d998fb9fd43bb8c2c9194a4',
   'Men''s Air Cushion Running Sneakers (Sizes 42-46)',
   'Sizes 42 to 46.'),
  ('c72af169-6494-45c4-a1ca-62c03bea767c', 'a3056d1353c4f9bbf1d3800b21337617', 'b594d27156746297552a54bca9964955',
   'Men''s Low-Top Sneakers (Orange, Sizes 42-47)',
   'Sizes 42 to 47.'),
  ('ab855e83-b33c-4870-9b47-43f6c84db599', '6795120166a7d5195d5c9287081aa2ae', '5d714b1c3e1fe6d1a9168766a9cc02ee',
   'Women''s Mini Satchel Bags (Assorted Colours, Boxed)',
   'Comes boxed.'),
  ('93a3b5fa-e58d-4557-a2c8-b2b754eb43f5', '3387fd45482ba249ce18500b022fc308', 'dd39901ab880924e001ecf83f923ea53',
   'Women''s Printed Chain Crossbody Bags (Boxed)',
   'Comes boxed.'),
  ('d69e8179-2ae8-490f-8cb0-9294345ef554', 'c9f335491eafebaef3d05b50441d23f8', 'c9f335491eafebaef3d05b50441d23f8',
   'ECLN Top-Handle Handbag with Mini Fan (Assorted Colours)',
   'Top-handle handbag that comes with a mini fan.'),
  ('44250f9c-556c-4e8e-b6de-21ef5cd8b1c0', 'e8166b9adb0c32347edd3bbc8cc2c1f1', '4cd14a4e819f2221d4486728f451a5d4',
   'Women''s Crossbody Wallet Bags (Assorted Colours, Boxed)',
   'Comes boxed.'),
  ('a3ccfd4e-350f-49d9-88b4-417bd97a2c28', '99dd5efd33e87b30132d9e4d79be72f0', '7876b65036a2ee0dfefdaab2debb1c7d',
   'Women''s Buckle Top-Handle Bag (Red)',
   'Still very much available'),
  ('2f411d28-03fd-4e95-a982-709cce794c0d', 'f4e2f3b32709ff27b584652dec9f6c49', '1a111afb95b01f0f8daecf83cecf32b5',
   'Women''s Handbags (Assorted Styles)',
   'Assorted styles. The price is for one bag.'),
  ('37c0285d-c1aa-44e7-9efa-31b656c982e3', '0d8bd16c0a4fbebdd95e9ca68241b627', 'b86b8296549e67850e1eac0d372c7495',
   'Women''s Knitted Mini Shoulder Bag (Sky Blue)',
   'Skyblue only'),
  ('9ae1c662-74d6-41bc-8f5c-1ff0e49a71b8', '4a9f573ae719587f3134eb72b7eb8757', 'efc329f516d19b5daaed27e0e243d20a',
   'Women''s Large Chevron Print Tote Bag (Green)',
   'Big size'),
  ('e85cca28-7f06-4a6d-bc63-ffc774a1920f', 'd1af61b674239b58c3e554c67451395b', '92238cd44a640ef35f206ffe2c0e4621',
   'Women''s Vanity Box Bags (Pink, Brown, White, Burgundy, Boxed)',
   'Comes boxed. Pink, brown, white or burgundy.'),
  ('fa122b7d-59e8-4003-a353-19434572855a', 'cceb2d16012a8f39d4f09f74e10b8efc', 'a58ad748cdef39126973de3b4defe1c0',
   'Women''s Corset Cami Top and Leopard Capri Set',
   'Main quality 🇨🇳'),
  ('10eb40df-c475-4f33-990c-8058accbff31', '49a09469e915c8126ca94ffd06bfce2e', 'bcc06ccee32924686a18961a39986a51',
   'Rechargeable Menstrual Heating Belt',
   'Menstrual belt

Video audio transcript (may contain recognition errors)
If you get bad period cramps, then you need this. This is a cordless, wearable heating pad for your cramps and back pain. There are three different heating modes and three different massage modes that you can adjust based on what you need at the time. The band is adjustable to fit all waist sizes and has this really easy open closure. It''s got this really soft, velvety fabric on the inside and I just love the way it feels. The battery will last you up to five hours on a full charge and you can wear it pretty much anywhere. It''s not big and bulky, so you can have it on under your clothes if you want, and you can wear it around the house and still experience its full benefits. No, seriously, it''s like no bigger than my hand, and it easily fits in your purse, your nightstand, your overnight bag, or even your desk drawer at work. It also automatically turns off after 30 minutes, so I don''t feel bad about falling asleep in it every night. Okay, but no, seriously, if you haven''t gotten yours yet, what are you waiting for?'),
  ('16f77080-5881-48c1-bcf8-e1167f0ea609', 'af6726f88349a5dde095c72816029ae4', '8167526b3efcbbeacf82c5d6a5e85c69',
   'Women''s Flared Jeans (Blue)',
   'Available in several sizes.'),
  ('e6d867b0-1b49-440d-9e34-cd363ffbcd79', '43c0f7db2fa34c8f05a29dd9b8098ca2', 'dc1b53b6892388bb869962f1d8de92f6',
   'Women''s Denim Jorts (Blue)',
   'So fooooiiinee😍😍😍😍'),
  ('3d4bda86-ebfd-4cf8-ab52-293faafa1c85', 'e8166b9adb0c32347edd3bbc8cc2c1f1', 'c7b5930aaab527cac65d868918affc29',
   'Women''s Monogram Tote Handbags with Pouch (Assorted)',
   'Comes boxed.'),
  ('b3125657-435e-4a91-8422-ca24e6821574', '67c5f290ec7ec87f3b8d91e6801f9cfa', '5f37083f85d2286f801aef561afaaae2',
   'Women''s Ruched Pleated Maxi Dress (Brown, Purple, Wine, White)',
   'Oya send money asap'),
  ('dc0b62d2-7b8d-4e15-9b2d-3e0548ed8878', '4d58929641ec101093203ab5daab30ea', '7d15b9ea075618c9f2a28e612758cf8e',
   'Women''s Tiered Polka-Dot Mini Dress (Blue, Yellow, White)',
   'Limited stock 🇨🇳'),
  ('29b35729-75a3-428c-ad1d-300dc9fb87fc', 'feffa692759ce89e13ee45d9656d6ec6', '15d97e71e61c3d5cae86436b4cfacdaf',
   'Women''s Striped One-Shoulder Bodycon Dress',
   'Ikweji 🇨🇳'),
  ('56c16ac2-3785-4e6f-bffc-463350485dfc', '8371a03dea6d36fb3520b7b182f3f5b8', 'f43e8c3b06e761e6a649e856cb130bbc',
   'Women''s Front-Slit Bodycon Midi Dress Bundle (Black, Red, Orange, Green)',
   'Restocked. Sold as a bundle.'),
  ('b438794e-437b-41f2-9ff8-c748ee34fcb1', '4d58929641ec101093203ab5daab30ea', '24d7868757c73f504a3da75181573e77',
   'Women''s Monogram Polo Top and Pencil Skirt Set (Brown, Blue, Red, Wine)',
   'Limited stock 🇨🇳'),
  ('aa863e6f-cb6b-4368-b455-43f52600d092', '033982f6dc9badd44b518b89b9da258d', '99af7b3fd933b7639967b7200c26d09b',
   'Women''s Button-Front Long-Sleeve Knit Midi Dress with Fringe Hem (Wine, Blue, Pink, Brown)',
   'Available in colors'),
  ('f1746ae8-a808-42c4-bac5-1e227e3538ef', '377d635c6d5ea28be4c3f825a4d70e99', '0b8dcc1617cb95bd01f748f6aa455fb2',
   'Unidentified Item (No Photos)',
   'Unidentified Item (No Photos)'),
  ('dbdcefbc-e863-40d5-b37e-7ed705249194', 'cecf731613789f297a0a8172856bed81', 'cfe8b42ec8a2cb67fc61e1d6e5c10613',
   'Habik Eau de Parfum',
   'Habik'),
  ('6bd362d0-44d6-45fb-9484-9295c7042ef2', '377d635c6d5ea28be4c3f825a4d70e99', '49236caf72ae8f0a9c4d5e6f9015ebc2',
   'Habik Eau de Parfum (Duplicate Listing)',
   'Habik Eau de Parfum (Duplicate Listing)'),
  ('c4b33c87-f2fe-4459-a045-184c9876f951', '0318db3068b60b3d5cc0e1aaaa9e00e0', '4235acfa2cfcf258a8883e73ef3b9d9a',
   'Kids'' Light-Up Bubble Gun (Big and Small)',
   'Available in big and small sizes.'),
  ('e3961740-24cd-40d9-bec5-a9242133c90b', 'f89a001441041e0ddd257d1d9d5a458e', '83243ee22da3df6bf15bdb1328f85005',
   'Women''s Quilted Patent Top-Handle Handbag (Black, Pink, Green, Blue)',
   'Black pink green and blue'),
  ('43942c44-d006-4418-9737-025cbb1defdd', '389771470af5ae3b10169eca6496f621', '67cb676f23d956850adeaa6b874181fb',
   'Women''s Monogram Boston Handbag with Box (Assorted)',
   'Comes boxed.'),
  ('4b1a6edc-315a-4597-9615-ed1e7e3fe6c5', '48ff3aa49e323bdcd26ebb17b5279cf9', '96814bbc4c3f4c9a9ddc62fc598093e5',
   'Women''s Oversized T-Shirts, 2 Pieces (Black)',
   'Set of 2 pieces.'),
  ('8ff7023d-7d68-4e66-8add-499a3b7c0f8f', '79c3e37d7aded19cf031834785b2e52d', '1c1a8d03d2d0d7279e3d134d587908e4',
   'Women''s Oversized Logo T-Shirt',
   'no blue check the next post for available sizes'),
  ('17c896fd-b897-4f1d-97cf-daa721c02f71', '8896d5f5d88ef62f1f7a14e2663e542f', 'b2beec23329ba5db30afbcfb5ab09cae',
   'Women''s Cropped Sweatshirt and Joggers Set (Black)',
   'promo price oh quality choke ooh'),
  ('13fee9f8-c47b-4640-af74-024b0b1d8dbc', '8b491fa46713461d50a4b58e7da1e84f', 'ab5e4e4986d8984b137fb01374510be9',
   'Women''s Rhinestone Halter Bodycon Mini Dress (Black), Sizes S–L',
   'Sizes: small, medium, large.'),
  ('e0e81d20-9e5d-4631-9c0e-0a487acb16d4', '1a272b9821ea3f79e743d0429abb1a21', 'b0f305f44f43dc16215a53ae1bc40f1a',
   'Women''s Wide-Leg Joggers with Side Stripes (Grey)',
   'promo price oh quality choke oh'),
  ('adf3bb8f-e736-4ac4-98aa-3a0777ecdf2f', 'bdd1bbe7c78da3e62778a79424652ff3', 'f8f543705c4c77c5178c7fa7d2c37972',
   'Women''s Long-Sleeve Polo Top (Off-White)',
   'off white available'),
  ('c2fd147c-503e-4722-9024-a9b5e0e96c0e', '1134a20938c8b378b591b971d0ab7db4', '434a670f56e04b673ad310387cdc5d03',
   'Women''s ''Spicy'' Graphic Crop T-Shirt (Yellow)',
   'yellow available'),
  ('a295b545-8fcd-4c59-8504-f53be915ec97', '3a7185d044d2856c17982a8489f82221', 'c146b11df32be74f1bab4b4a39d37af2',
   'Women''s Graphic Print T-Shirt (Black, White, Yellow, Pink)',
   'black white. yellow pink');

drop table if exists buysell_price_targets;
create temporary table buysell_price_targets as
select c.product_id, p.name as old_name, p.description as old_description, c.new_name, c.new_description
from buysell_price_cleanup c
join public.products p on p.id = c.product_id
where md5(coalesce(p.description, '')) = c.old_description_md5
  and md5(coalesce(p.name, '')) = c.old_name_md5;

-- A product cleaned before keeps its first old text.
insert into public.description_price_cleanup (product_id, old_name, new_name, old_description, new_description)
select product_id, old_name, new_name, old_description, new_description from buysell_price_targets
on conflict (product_id) do update
  set new_name = excluded.new_name, new_description = excluded.new_description, cleaned_at = now();

-- No "new product" alerts for an edit.
alter table public.products disable trigger on_product_published;
update public.products p
   set name = t.new_name, description = t.new_description
  from buysell_price_targets t
 where p.id = t.product_id;
alter table public.products enable trigger on_product_published;

drop table buysell_price_targets;
drop table buysell_price_cleanup;
