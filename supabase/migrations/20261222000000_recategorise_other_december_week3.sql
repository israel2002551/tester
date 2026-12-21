-- The products in "Other" on 22 December 2026, sorted and renamed.
--
-- 98 products had landed in Other since 11 December (WhatsApp imports
-- named after captions such as "🔥 NOW (WAS )!", "boxed" or "Resell to").
-- Each was looked at photo by photo, and frame by frame for videos:
--   fashion                               82
--   beauty                                4
--   home                                  1
--   toys & games                          1
--   rejected (not products, or no photos) 10
--
-- Rejected products no longer show: four had no photos or videos (two
-- pickup notices, a TikTok live link and a "resell to" note); two are
-- payment and chat screenshots; two are a party flyer with a cash
-- giveaway link; one is a thank-you video; and one repeats the Habik
-- perfume listing at a higher "resell to" price.
--
-- Photos: 7 listings lose photos that are not theirs. Six began with
-- the last photo of the seller's previous post (another bag, dress or set),
-- which was the picture shown in the feed. The Pikasso perfume listing also
-- carried two bank-transfer screenshots with a customer's name and account
-- number. Photos change only if the listing still has the photos looked at.
--
-- Descriptions: 27 are replaced. Most said only "🔥 NOW (WAS )!", a
-- price template with the prices missing; the others were wrong for the
-- product (a seller's status message, "Black item" for a blue and pink set,
-- "White item" for a monogram bag). The rest keep the seller's caption.
--
-- Every change is recorded in public.other_category_review. Running this
-- again changes nothing: only products still in Other are touched.
--
-- To undo (add "and r.reviewed_at::date = '<day it ran>'" for this round only):
--   alter table public.products disable trigger on_product_published;
--   update public.products p set name = r.old_name, category = r.old_category,
--          audience = r.old_audience, status = r.old_status,
--          description = coalesce(r.old_description, p.description),
--          image_url = coalesce(r.old_image_url, p.image_url),
--          images = coalesce(r.old_images, p.images)
--     from public.other_category_review r where r.product_id = p.id;
--   alter table public.products enable trigger on_product_published;

alter table public.other_category_review
  add column if not exists old_description text,
  add column if not exists new_description text,
  add column if not exists old_image_url text,
  add column if not exists new_image_url text,
  add column if not exists old_images jsonb,
  add column if not exists new_images jsonb;

drop table if exists buysell_other_review;
create temporary table buysell_other_review (
  id uuid primary key,
  category text not null,
  audience text,
  name text not null,
  status text,
  description text,
  image_url text,
  images jsonb,
  expected_images jsonb
);
insert into buysell_other_review (id, category, audience, name, status, description, image_url, images, expected_images) values
  ('242ce34e-391d-4124-82a8-a3052816d579', 'home', null, 'Outdoor Patio Sofa Set with Coffee Table', null, null, null, null, null), -- 1. was: Bring and get this set
  ('1a80fff3-1778-482f-9eb5-9bda0e2b6ec9', 'services', null, 'Pickup Notice (Not a Product)', 'rejected', null, null, null, null), -- 2. was: Good morning everyone
  ('86f69d49-292a-4278-abad-1ce9fa019e6e', 'beauty', 'women', 'Pikasso Eau de Parfum (Pink)', null, 'Pikasso eau de parfum from the Luxury Collection, in a pink marble-print bottle and box.', 'https://res.cloudinary.com/dgxodmnp/image/upload/v1797196986/buysell/whatsapp/2026-12/ef903bbd5b9ea4c05c7c3bba_0.jpg', '["https://res.cloudinary.com/dgxodmnp/image/upload/v1797196986/buysell/whatsapp/2026-12/ef903bbd5b9ea4c05c7c3bba_0.jpg"]'::jsonb, '["https://res.cloudinary.com/dgxodmnp/image/upload/v1797196986/buysell/whatsapp/2026-12/ef903bbd5b9ea4c05c7c3bba_0.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797196988/buysell/whatsapp/2026-12/ef903bbd5b9ea4c05c7c3bba_1.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797196989/buysell/whatsapp/2026-12/ef903bbd5b9ea4c05c7c3bba_2.jpg"]'::jsonb), -- 3. was: Hello everyone! ❤️
  ('262a4e24-bca4-4866-b874-a5269f20cbe8', 'services', null, 'Customer Chat Screenshots (Not a Product)', 'rejected', null, null, null, null), -- 4. was: Both
  ('7684a500-18b6-4ad2-9e0b-475e02613833', 'services', null, 'Payment Screenshot (Not a Product)', 'rejected', null, null, null, null), -- 5. was: Order pm rebel and kharmah
  ('ad7b90e9-d520-47e3-bf7f-ddb66fab0fd0', 'fashion', 'women', 'Women''s Pink Heart Pendant and Stud Earrings Set', null, 'Pink heart pendant necklace with matching heart stud earrings.', null, null, null), -- 6. was: 🔥 NOW (WAS )!
  ('da953f72-5542-4ec0-8b4b-31bf556727fa', 'fashion', 'women', 'Women''s Glitter Heart Pendant Necklace and Earrings Set', null, 'Orange glitter heart pendant on a gold-tone chain, with matching heart stud earrings.', null, null, null), -- 7. was: 🔥 NOW (WAS )!
  ('6b7962ce-3a20-4251-9db6-214177cdf313', 'fashion', 'women', 'Women''s Purple Crystal Pendant and Stud Earrings Set', null, 'Purple crystal pendant with matching stud earrings.', null, null, null), -- 8. was: 🔥 NOW (WAS )!
  ('3d4bda86-ebfd-4cf8-ab52-293faafa1c85', 'fashion', 'women', 'Women''s Monogram Tote Handbags with Pouch (Assorted)', null, null, null, null, null), -- 9. was: 13500 boxed
  ('f13d4826-b143-48cb-a692-d59fee865395', 'fashion', 'women', 'Women''s Glitter Flap Shoulder Bag (Assorted Colours)', null, null, 'https://res.cloudinary.com/dgxodmnp/image/upload/v1797197026/buysell/whatsapp/2026-12/9a18b9e2d662852fd332ddf2_1.jpg', '["https://res.cloudinary.com/dgxodmnp/image/upload/v1797197026/buysell/whatsapp/2026-12/9a18b9e2d662852fd332ddf2_1.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197027/buysell/whatsapp/2026-12/9a18b9e2d662852fd332ddf2_2.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197027/buysell/whatsapp/2026-12/9a18b9e2d662852fd332ddf2_3.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197028/buysell/whatsapp/2026-12/9a18b9e2d662852fd332ddf2_4.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197028/buysell/whatsapp/2026-12/9a18b9e2d662852fd332ddf2_5.jpg"]'::jsonb, '["https://res.cloudinary.com/dgxodmnp/image/upload/v1797197026/buysell/whatsapp/2026-12/9a18b9e2d662852fd332ddf2_0.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197026/buysell/whatsapp/2026-12/9a18b9e2d662852fd332ddf2_1.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197027/buysell/whatsapp/2026-12/9a18b9e2d662852fd332ddf2_2.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197027/buysell/whatsapp/2026-12/9a18b9e2d662852fd332ddf2_3.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197028/buysell/whatsapp/2026-12/9a18b9e2d662852fd332ddf2_4.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197028/buysell/whatsapp/2026-12/9a18b9e2d662852fd332ddf2_5.jpg"]'::jsonb), -- 10. was: boxed
  ('b3125657-435e-4a91-8422-ca24e6821574', 'fashion', 'women', 'Women''s Ruched Pleated Maxi Dress (Brown, Purple, Wine, White)', null, null, 'https://res.cloudinary.com/dgxodmnp/image/upload/v1797197030/buysell/whatsapp/2026-12/b438579862b6e61dcc742798_1.jpg', '["https://res.cloudinary.com/dgxodmnp/image/upload/v1797197030/buysell/whatsapp/2026-12/b438579862b6e61dcc742798_1.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197031/buysell/whatsapp/2026-12/b438579862b6e61dcc742798_2.jpg"]'::jsonb, '["https://res.cloudinary.com/dgxodmnp/image/upload/v1797197029/buysell/whatsapp/2026-12/b438579862b6e61dcc742798_0.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197030/buysell/whatsapp/2026-12/b438579862b6e61dcc742798_1.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197031/buysell/whatsapp/2026-12/b438579862b6e61dcc742798_2.jpg"]'::jsonb), -- 11. was: 9000 Oya send money asap
  ('a1ce48e7-83e0-4650-b83d-78274a92fec1', 'fashion', 'women', 'Women''s Striped Long-Sleeve Bodycon Midi Dress (4 Colours)', null, null, null, null, null), -- 12. was: Multi-Color Product
  ('da2db5fe-70c7-4a0c-834a-a6ebe5493945', 'services', null, 'Pickup Notice (Not a Product)', 'rejected', null, null, null, null), -- 13. was: Please where are we for those still coming for pickup
  ('2c26d395-a14a-4b0c-bb50-58a40d781f39', 'fashion', 'women', 'Women''s Striped Long-Sleeve Bodycon Midi Dress', null, null, null, null, null), -- 14. was: Best seller 🇨🇳
  ('dc0b62d2-7b8d-4e15-9b2d-3e0548ed8878', 'fashion', 'women', 'Women''s Tiered Polka-Dot Mini Dress (Blue, Yellow, White)', null, null, null, null, null), -- 15. was: Limited stock 11500🇨🇳
  ('29b35729-75a3-428c-ad1d-300dc9fb87fc', 'fashion', 'women', 'Women''s Striped One-Shoulder Bodycon Dress', null, null, null, null, null), -- 16. was: Ikweji 10500🇨🇳
  ('56c16ac2-3785-4e6f-bffc-463350485dfc', 'fashion', 'women', 'Women''s Front-Slit Bodycon Midi Dress Bundle (Black, Red, Orange, Green)', null, null, 'https://res.cloudinary.com/dgxodmnp/image/upload/v1797197039/buysell/whatsapp/2026-12/d090427e2a5bd826dce3efd8_1.jpg', '["https://res.cloudinary.com/dgxodmnp/image/upload/v1797197039/buysell/whatsapp/2026-12/d090427e2a5bd826dce3efd8_1.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197040/buysell/whatsapp/2026-12/d090427e2a5bd826dce3efd8_2.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197040/buysell/whatsapp/2026-12/d090427e2a5bd826dce3efd8_3.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197041/buysell/whatsapp/2026-12/d090427e2a5bd826dce3efd8_4.jpg"]'::jsonb, '["https://res.cloudinary.com/dgxodmnp/image/upload/v1797197038/buysell/whatsapp/2026-12/d090427e2a5bd826dce3efd8_0.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197039/buysell/whatsapp/2026-12/d090427e2a5bd826dce3efd8_1.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197040/buysell/whatsapp/2026-12/d090427e2a5bd826dce3efd8_2.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197040/buysell/whatsapp/2026-12/d090427e2a5bd826dce3efd8_3.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197041/buysell/whatsapp/2026-12/d090427e2a5bd826dce3efd8_4.jpg"]'::jsonb), -- 17. was: 6500 Bundle
  ('8754579a-235d-4b41-b84b-cacaabcd2d5d', 'fashion', 'women', 'Women''s Short-Sleeve Front-Slit Bodycon Midi Dress (Pink)', null, null, null, null, null), -- 18. was: New in 🇨🇳
  ('2494c8f4-2af3-497e-8069-f990a02f7883', 'fashion', 'women', 'Women''s Striped Polo Bodycon Midi Dress', null, null, null, null, null), -- 19. was: Main quality 🇨🇳
  ('b438794e-437b-41f2-9ff8-c748ee34fcb1', 'fashion', 'women', 'Women''s Monogram Polo Top and Pencil Skirt Set (Brown, Blue, Red, Wine)', null, null, 'https://res.cloudinary.com/dgxodmnp/image/upload/v1797197049/buysell/whatsapp/2026-12/ae25790fcd284daeceacd10a_1.jpg', '["https://res.cloudinary.com/dgxodmnp/image/upload/v1797197049/buysell/whatsapp/2026-12/ae25790fcd284daeceacd10a_1.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197050/buysell/whatsapp/2026-12/ae25790fcd284daeceacd10a_2.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197050/buysell/whatsapp/2026-12/ae25790fcd284daeceacd10a_3.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197051/buysell/whatsapp/2026-12/ae25790fcd284daeceacd10a_4.jpg"]'::jsonb, '["https://res.cloudinary.com/dgxodmnp/image/upload/v1797197048/buysell/whatsapp/2026-12/ae25790fcd284daeceacd10a_0.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197049/buysell/whatsapp/2026-12/ae25790fcd284daeceacd10a_1.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197050/buysell/whatsapp/2026-12/ae25790fcd284daeceacd10a_2.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197050/buysell/whatsapp/2026-12/ae25790fcd284daeceacd10a_3.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197051/buysell/whatsapp/2026-12/ae25790fcd284daeceacd10a_4.jpg"]'::jsonb), -- 20. was: Limited stock 11500🇨🇳
  ('1d420ad5-8bdd-4062-9a35-2bbb00925bbd', 'fashion', 'women', 'Women''s Short-Sleeve Shirt and Wide-Leg Trousers Set (Blue, Pink)', null, 'Women''s two-piece set: short-sleeve shirt and wide-leg trousers.', null, null, null), -- 21. was: Black Item
  ('645256a1-5048-46b2-9be7-a9facdba315d', 'fashion', 'women', 'Women''s Short-Sleeve Shirt and Wide-Leg Trousers Set (Blue, Pink, Brown)', null, null, null, null, null), -- 22. was: Restocked Item
  ('128b0f1d-4ea1-48e0-8b37-cb785cf7701b', 'fashion', 'women', 'Women''s Wave-Pattern Knit Top and Trousers Set (Brown, Pink, Blue)', null, null, 'https://res.cloudinary.com/dgxodmnp/image/upload/v1797197054/buysell/whatsapp/2026-12/af5162de3b18472ff32d87e7_1.jpg', '["https://res.cloudinary.com/dgxodmnp/image/upload/v1797197054/buysell/whatsapp/2026-12/af5162de3b18472ff32d87e7_1.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197055/buysell/whatsapp/2026-12/af5162de3b18472ff32d87e7_2.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197055/buysell/whatsapp/2026-12/af5162de3b18472ff32d87e7_3.jpg"]'::jsonb, '["https://res.cloudinary.com/dgxodmnp/image/upload/v1797197053/buysell/whatsapp/2026-12/af5162de3b18472ff32d87e7_0.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197054/buysell/whatsapp/2026-12/af5162de3b18472ff32d87e7_1.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197055/buysell/whatsapp/2026-12/af5162de3b18472ff32d87e7_2.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197055/buysell/whatsapp/2026-12/af5162de3b18472ff32d87e7_3.jpg"]'::jsonb), -- 23. was: Excellent quality 🇨🇳
  ('aa863e6f-cb6b-4368-b455-43f52600d092', 'fashion', 'women', 'Women''s Button-Front Long-Sleeve Knit Midi Dress with Fringe Hem (Wine, Blue, Pink, Brown)', null, null, 'https://res.cloudinary.com/dgxodmnp/image/upload/v1797197058/buysell/whatsapp/2026-12/a7645ba81c357f45abf0bcb6_1.jpg', '["https://res.cloudinary.com/dgxodmnp/image/upload/v1797197058/buysell/whatsapp/2026-12/a7645ba81c357f45abf0bcb6_1.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197059/buysell/whatsapp/2026-12/a7645ba81c357f45abf0bcb6_2.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197059/buysell/whatsapp/2026-12/a7645ba81c357f45abf0bcb6_3.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197060/buysell/whatsapp/2026-12/a7645ba81c357f45abf0bcb6_4.jpg"]'::jsonb, '["https://res.cloudinary.com/dgxodmnp/image/upload/v1797197058/buysell/whatsapp/2026-12/a7645ba81c357f45abf0bcb6_0.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197058/buysell/whatsapp/2026-12/a7645ba81c357f45abf0bcb6_1.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197059/buysell/whatsapp/2026-12/a7645ba81c357f45abf0bcb6_2.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197059/buysell/whatsapp/2026-12/a7645ba81c357f45abf0bcb6_3.jpg","https://res.cloudinary.com/dgxodmnp/image/upload/v1797197060/buysell/whatsapp/2026-12/a7645ba81c357f45abf0bcb6_4.jpg"]'::jsonb), -- 24. was: Available in colors 13500
  ('9485f5e7-cb4d-484b-a17b-c1de3bd43872', 'fashion', 'women', 'Women''s Printed Shirt and Wide-Leg Trousers Set (Brown)', null, null, null, null, null), -- 25. was: Restocked Best Seller Item
  ('0676d83f-22ec-404a-8302-1f13baa68a36', 'fashion', 'women', 'Women''s Contrast Long-Sleeve Top and Flared Trousers Set (Yellow, Black)', null, null, null, null, null), -- 26. was: 2pcs Chinese Product
  ('ffbe07e3-cc03-41e0-a9e4-764ff831d15e', 'fashion', 'women', 'Women''s Red Crystal Drop Earrings', null, 'Red faceted crystal drop earrings.', null, null, null), -- 27. was: 🔥 NOW (WAS )!
  ('86336a0b-1e73-4ae7-81bf-327f6f3f5535', 'fashion', 'women', 'Women''s Teardrop Earrings (Blue, Silver Glitter)', null, 'Teardrop earrings in blue or silver glitter.', null, null, null), -- 28. was: 🔥 NOW (WAS )!
  ('2e57a526-ff43-450b-a476-3ed4430e974f', 'fashion', 'women', 'Women''s Striped Mary Jane Sneakers (White, Red), Sizes 38–42', null, null, null, null, null), -- 29. was: 38 to 42
  ('b616adde-5a1e-4320-be32-2fb6f0440ad0', 'fashion', 'women', 'Women''s Pearl and Red Flower Stud Earrings', null, 'Two pairs of stud earrings: white pearls and red flowers.', null, null, null), -- 30. was: 🔥 NOW (WAS )!
  ('bfee8710-6697-4171-8b8d-58d95f8d4134', 'fashion', 'unisex', 'Iced-Out Square Roman Numeral Watch (Gold, Green or Clear Stones)', null, null, null, null, null), -- 31. was: Ice Cartier
  ('221f10d6-ec71-436e-915a-e376d82ec394', 'fashion', 'women', 'Women''s Glitter Flower Stud Earrings Set (Pink, Red)', null, 'Set of glitter flower stud earrings in pink and red.', null, null, null), -- 32. was: 🔥 NOW (WAS )!
  ('f1746ae8-a808-42c4-bac5-1e227e3538ef', 'fashion', null, 'Unidentified Item (No Photos)', 'rejected', null, null, null, null), -- 33. was: Resell to
  ('bccd510e-4521-4a3f-a897-6ecf057163c4', 'beauty', 'women', 'Khsafa Pink Eau de Parfum', null, null, null, null, null), -- 34. was: Khsafa Pink
  ('dbdcefbc-e863-40d5-b37e-7ed705249194', 'beauty', null, 'Habik Eau de Parfum', null, null, null, null, null), -- 35. was: Habik 38000
  ('6bd362d0-44d6-45fb-9484-9295c7042ef2', 'beauty', null, 'Habik Eau de Parfum (Duplicate Listing)', 'rejected', null, null, null, null), -- 36. was: Resell to
  ('d66d15dc-aebd-459e-937f-e058d2fde980', 'beauty', null, 'French Avenue Veneno and Veneno Scarlet Eau de Parfum', null, null, null, null, null), -- 37. was: Veneno Scarlet
  ('cea2fd09-6eef-438b-aea4-6494d050c938', 'fashion', 'kids', 'Girls'' Denim Jacket, Tank Top and Skirt 3-Piece Set', null, null, null, null, null), -- 38. was: 3-in-1 Bundle
  ('c9e42b8c-7887-48b1-b7b9-714f36696df0', 'fashion', 'kids', 'Boys'' Denim Jacket, T-Shirt and Jeans Set (Ages 3–5)', null, null, null, null, null), -- 39. was: Available,3,4,5,yrs
  ('e162eaaa-0148-4d95-be4f-a8d1a2644f91', 'fashion', 'kids', 'Girls'' Denim Shirt and Wide-Leg Jeans Set (Ages 3–6)', null, null, null, null, null), -- 40. was: Available,3,5,6,yrs
  ('4335ca8c-ea12-4f1c-8b14-6b6afbb65bc1', 'fashion', 'kids', 'Girls'' Striped Shirt with Tie (Wholesale, 3+ Pieces)', null, null, null, null, null), -- 41. was: Wholesale Bulk Items (3+ Units)
  ('b80ea3c9-81d1-4d61-ae06-1d405c67548a', 'fashion', 'kids', 'Girls'' Striped Shirt with Tie (Single Piece)', null, null, null, null, null), -- 42. was: Single Unit Item
  ('6adc8df1-30bf-478c-a235-40becaa2a894', 'fashion', 'kids', 'Boys'' Black Jacket and Striped Shirt Set (Ages 6–10)', null, null, null, null, null), -- 43. was: Available 6,10 yrs
  ('a12facbe-6ebe-4799-8e81-6dd43002ca35', 'fashion', 'kids', 'Kids'' Double-Buckle Sandals (Black, White), Sizes 21–23', null, null, null, null, null), -- 44. was: White 21, 22, 23
  ('66e42682-3a39-4948-86d7-5d3c3d01c433', 'fashion', 'women', 'Women''s Fluffy Heart-Shaped Sunglasses (Pink, Blue, Red)', null, null, null, null, null), -- 45. was: Pink, Blue, and Red Items
  ('43939ea2-b314-4c7d-9cca-bc83562663f1', 'fashion', 'kids', 'Kids'' Colour-Block Jacket and Trousers Set (Ages 4–5)', null, null, null, null, null), -- 46. was: Available 5, 4 yrs
  ('3ec55114-69d5-4d3a-bde2-50ed5e4ee335', 'fashion', 'women', 'Women''s Mini Top-Handle Handbags, Pair (Pink)', null, null, null, null, null), -- 47. was: Pink Item
  ('12a6263b-f040-42df-b47e-0805aa50c941', 'fashion', 'women', 'Women''s High-Waist Denim Shorts (Assorted Styles)', null, null, null, null, null), -- 48. was: Available
  ('9e56e120-afb2-4639-a3a5-3c0ca4bdf2e0', 'fashion', 'women', 'Women''s Straw Sun Hat and Beach Tote Bag Set (Assorted)', null, null, null, null, null), -- 49. was: for the combo on sales
  ('37204783-8dc1-4a80-87bd-2095a3117a0d', 'fashion', 'women', 'Women''s ''Summer'' Straw Hat and Tote Bag Set (Cream, Black)', null, null, null, null, null), -- 50. was: for the combo on sales
  ('a7c43cdc-d8b4-4df9-b9d2-79fa1c4e8b18', 'fashion', 'women', 'Women''s Polka-Dot Cut-Out Top and Flared Trousers Set (White, Black)', null, null, null, null, null), -- 51. was: up and down available
  ('dba2a932-efc5-40cd-bfae-e65d5c6d60ca', 'fashion', 'women', 'Women''s Blue Cube Drop Earrings', null, 'Blue ombré cube drop earrings.', null, null, null), -- 52. was: 🔥 NOW (WAS )!
  ('f4373ccb-0fc7-48f3-a9db-8abb5fbdfcb9', 'fashion', 'women', 'Women''s Gold Glitter Cube Drop Earrings', null, 'Gold glitter cube drop earrings.', null, null, null), -- 53. was: 🔥 NOW (WAS )!
  ('4d58700f-1119-4ed9-ad06-2a3a7fd45479', 'fashion', 'women', 'Women''s Clear Glitter Heart Drop Earrings', null, 'Clear glitter heart drop earrings.', null, null, null), -- 54. was: 🔥 NOW (WAS )!
  ('f194735a-c1d0-418b-aebb-3c54b03336a9', 'fashion', 'women', 'Women''s Lilac Teardrop Earrings', null, 'Lilac teardrop earrings.', null, null, null), -- 55. was: 🔥 NOW (WAS )!
  ('8b999533-9c53-4c38-a366-dfef0576f1ac', 'fashion', 'women', 'Women''s Pearl Drop Earrings', null, 'Large pearl-effect drop earrings.', null, null, null), -- 56. was: 🔥 NOW (WAS )!
  ('df6affbd-ab0b-430d-8f08-f5a7280af618', 'fashion', 'women', 'Women''s White and Gold Glitter Statement Earrings', null, 'White and gold glitter statement drop earrings.', null, null, null), -- 57. was: 🔥 NOW (WAS )!
  ('82a1ad1e-c3fe-48ef-8ecb-33111d1d3d2b', 'fashion', 'women', 'Women''s Silver Glitter Leaf Drop Earrings', null, 'Silver glitter leaf drop earrings.', null, null, null), -- 58. was: 🔥 NOW (WAS )!
  ('c4b33c87-f2fe-4459-a045-184c9876f951', 'toys & games', 'kids', 'Kids'' Light-Up Bubble Gun (Big and Small)', null, null, null, null, null), -- 59. was: Big Small 10500
  ('03561b76-f5f4-4052-a490-648415757732', 'fashion', 'women', 'Women''s Quilted Chain Shoulder Bag with Box (Assorted Colours)', null, null, null, null, null), -- 60. was: boxed
  ('8ced0d6b-129e-4cf2-aa62-c68daf1ce02e', 'fashion', 'women', 'Women''s Monogram Vanity Case Bag with Box (Assorted)', null, 'Monogram vanity case bag, sold in its box.', null, null, null), -- 61. was: White Boxed Item
  ('ef57ae32-8e5f-43ce-b2e7-05c7e4a9258a', 'fashion', 'women', 'Women''s Monogram Top-Handle Handbag with Box (Assorted)', null, null, null, null, null), -- 62. was: boxed
  ('df56a844-c523-4bce-b896-8a4bcc57726f', 'fashion', 'women', 'Women''s 3-in-1 Tote Handbag Set (Assorted Colours)', null, null, null, null, null), -- 63. was: 3-in-1 Product
  ('613ae5e3-838b-4e9a-acd0-d4083fa0a119', 'fashion', 'women', 'Women''s Small Top-Handle Handbag (Black)', null, null, null, null, null), -- 64. was: Black Small Size Item
  ('99477d33-9ad9-406b-8242-c04e8450f25d', 'fashion', 'women', 'Women''s Mini Vanity Box Bag with Box (Assorted)', null, null, null, null, null), -- 65. was: boxed
  ('110ebf27-5a51-4b10-b1f0-f04d5b50f951', 'fashion', 'women', 'Women''s Mini Vanity Bag with Horse Charm and Gift Box (Assorted)', null, null, null, null, null), -- 66. was: boxed
  ('e3961740-24cd-40d9-bec5-a9242133c90b', 'fashion', 'women', 'Women''s Quilted Patent Top-Handle Handbag (Black, Pink, Green, Blue)', null, null, null, null, null), -- 67. was: 9500 Black pink green and blue
  ('43942c44-d006-4418-9737-025cbb1defdd', 'fashion', 'women', 'Women''s Monogram Boston Handbag with Box (Assorted)', null, null, null, null, null), -- 68. was: 18500 boxed
  ('2132f946-569e-430e-90a0-7789a11f1f65', 'fashion', 'women', 'Women''s Bow-Detail Top-Handle Handbag with Box (Assorted)', null, null, null, null, null), -- 69. was: boxed
  ('67f62a1f-07ea-47f0-8e9b-dbb95bd45e75', 'services', null, 'Party Flyer and Giveaway Post (Not a Product)', 'rejected', null, null, null, null), -- 70. was: https://chat.whatsapp.com/IdjYlt24Vs9BVIxeMJMIXc?s=cl&p=i&iam=2
  ('d0a6ebe4-b8c0-46ac-81f2-691df2e545ed', 'fashion', 'women', 'Women''s Assorted Stud Earrings Card (Stars and Hearts)', null, 'Card of assorted colourful stud earrings: stars, hearts and flowers.', null, null, null), -- 71. was: 🔥 NOW (WAS )!
  ('b9c64101-9d19-452f-a024-804107339249', 'fashion', 'women', 'Women''s Assorted Stud Earrings Card (Glitter and Gems)', null, 'Card of assorted stud earrings in glitter, gem and pearl styles.', null, null, null), -- 72. was: 🔥 NOW (WAS )!
  ('a36f3b54-a00d-45de-8e7f-2c25465bacff', 'fashion', 'women', 'Women''s Assorted Crystal Stud Earrings Card', null, 'Card of assorted crystal stud earrings.', null, null, null), -- 73. was: 🔥 NOW (WAS )!
  ('3595fdb8-72e1-4cb4-a668-d4d98741ad56', 'fashion', 'women', 'Women''s Red Flower Stud Earrings', null, 'Red flower stud earrings.', null, null, null), -- 74. was: 🔥 NOW (WAS )!
  ('61d47025-676d-4e40-b8ce-ce1d45b0f912', 'fashion', 'women', 'Women''s Glitter Heart and Bow Stud Earrings Set', null, 'Set of glitter heart and bow stud earrings in silver, red and pink.', null, null, null), -- 75. was: 🔥 NOW (WAS )!
  ('4cf7c63a-6695-4afb-89af-24603c6ed417', 'fashion', 'women', 'Women''s Glitter Stud Earrings Set (Assorted)', null, 'Set of assorted glitter stud earrings.', null, null, null), -- 76. was: 🔥 NOW (WAS )!
  ('86a57778-2dd6-4939-b9b8-6d7b0345e492', 'services', null, 'Party Flyer and Giveaway Post (Not a Product)', 'rejected', null, null, null, null), -- 77. was: 100K CASH GIVEAWAY UP FOR GRABS
  ('91c72023-cb62-417b-a8d0-7f135862b6f8', 'fashion', 'women', 'Women''s Clear Bow Drop Earrings', null, 'Clear bow drop earrings.', null, null, null), -- 78. was: 🔥 NOW (WAS )!
  ('51c6147e-1811-451f-8609-3c5f3ddea07c', 'fashion', 'women', 'Women''s Purple Crystal Statement Drop Earrings', null, 'Purple crystal statement drop earrings.', null, null, null), -- 79. was: 🔥 NOW (WAS )!
  ('c9c9ffc3-b608-4e88-9ca5-02f4b0d71e4f', 'fashion', 'women', 'Women''s Gold and White Heart Drop Earrings', null, 'Gold and white heart drop earrings.', null, null, null), -- 80. was: 🔥 NOW (WAS )!
  ('ac344655-0cc4-4f3f-b602-aa19bea750ed', 'fashion', 'women', 'Women''s Green Flower Drop Earrings', null, 'Green flower drop earrings.', null, null, null), -- 81. was: 🔥 NOW (WAS )!
  ('ec3c7f7e-25d1-4b28-943a-3ea8690f784c', 'services', null, 'Customer Thank-You Video (Not a Product)', 'rejected', null, null, null, null), -- 82. was: Thank you all my beautiful customers I love you all 🙏😘💖 I know you 
  ('0d1431d7-a93e-4c4b-a461-acb47bc074ce', 'fashion', 'women', 'Women''s Pointed Slingback Heels (Assorted Styles)', null, null, null, null, null), -- 83. was: each ☝️
  ('4b1a6edc-315a-4597-9615-ed1e7e3fe6c5', 'fashion', 'women', 'Women''s Oversized T-Shirts, 2 Pieces (Black)', null, null, null, null, null), -- 84. was: 11500. 2pcs
  ('8ff7023d-7d68-4e66-8add-499a3b7c0f8f', 'fashion', 'women', 'Women''s Oversized Logo T-Shirt', null, null, null, null, null), -- 85. was: 11500. no blue check the next post for available sizes
  ('16a808c8-dda9-4568-a2df-1c7190e14cc8', 'fashion', 'women', 'Women''s Pleated Halter-Neck Top and Wide-Leg Trousers Set (Assorted Colours)', null, null, null, null, null), -- 86. was: . quality 2pcs
  ('17c896fd-b897-4f1d-97cf-daa721c02f71', 'fashion', 'women', 'Women''s Cropped Sweatshirt and Joggers Set (Black)', null, null, null, null, null), -- 87. was: 9000. promo price oh quality choke ooh
  ('13fee9f8-c47b-4640-af74-024b0b1d8dbc', 'fashion', 'women', 'Women''s Rhinestone Halter Bodycon Mini Dress (Black), Sizes S–L', null, null, null, null, null), -- 88. was: 10500 size. small, medium, large
  ('e0e81d20-9e5d-4631-9c0e-0a487acb16d4', 'fashion', 'women', 'Women''s Wide-Leg Joggers with Side Stripes (Grey)', null, null, null, null, null), -- 89. was: 9000. promo price oh quality choke oh
  ('8355cdcb-50d1-42eb-80e1-69cacca256a8', 'fashion', 'women', 'Women''s Logo Crop T-Shirts (Orange, Black, White, Sea Green)', null, null, null, null, null), -- 90. was: Orange black white sea green
  ('adf3bb8f-e736-4ac4-98aa-3a0777ecdf2f', 'fashion', 'women', 'Women''s Long-Sleeve Polo Top (Off-White)', null, null, null, null, null), -- 91. was: 6500 off white available
  ('c2fd147c-503e-4722-9024-a9b5e0e96c0e', 'fashion', 'women', 'Women''s ''Spicy'' Graphic Crop T-Shirt (Yellow)', null, null, null, null, null), -- 92. was: 6500 yellow available
  ('a16d4687-16cf-4638-85b6-c6bcc43cf59b', 'fashion', 'women', 'Women''s T-Shirt and ''Swag'' Shorts Set (Assorted Colours)', null, null, null, null, null), -- 93. was: check the next post for available color's.
  ('a295b545-8fcd-4c59-8504-f53be915ec97', 'fashion', 'women', 'Women''s Graphic Print T-Shirt (Black, White, Yellow, Pink)', null, null, null, null, null), -- 94. was: 8500 black white. yellow pink
  ('3db18207-62ac-4642-a8b9-6731f9723671', 'fashion', 'women', 'Women''s Monogram Flap Crossbody Bag (Assorted Colours)', null, null, null, null, null), -- 95. was: boxed
  ('5fff9516-55c4-4042-821a-3ec617214914', 'services', null, 'TikTok Live Notice (Not a Product)', 'rejected', null, null, null, null), -- 96. was: https://vt.tiktok.com/ZS9a54FS3q4Xv-U1SMf/
  ('6dd7af98-3735-4bfa-91d4-42df92b793fa', 'fashion', 'women', 'Women''s Lace-Up Halter Bodycon Mini Dress (Black)', null, null, null, null, null), -- 97. was: New in Chic
  ('759e1780-a953-43bd-bb32-2b5828cf4321', 'fashion', 'women', 'Women''s Denim Knee-Length Shorts', null, null, null, null, null); -- 98. was: Available in store ✨💫🔥🇨🇳

-- Products touched here: those still in Other.
drop table if exists buysell_other_targets;
create temporary table buysell_other_targets as
select p.id, p.name, p.category, p.audience, p.status, p.description, p.image_url, p.images,
       r.name as new_name, r.category as new_category, r.audience as new_audience,
       coalesce(r.status, p.status) as new_status, r.description as new_description,
       case when r.images is not null and p.images = r.expected_images then r.image_url end as new_image_url,
       case when r.images is not null and p.images = r.expected_images then r.images end as new_images
from public.products p
join buysell_other_review r on r.id = p.id
where lower(btrim(coalesce(p.category, ''))) = 'other';

insert into public.other_category_review
  (product_id, old_name, old_category, old_audience, old_status, old_description,
   new_name, new_category, new_audience, new_status, new_description,
   old_image_url, new_image_url, old_images, new_images)
select id, name, category, audience, status, case when new_description is not null then description end,
       new_name, new_category, new_audience, new_status, new_description,
       case when new_images is not null then image_url end, new_image_url,
       case when new_images is not null then images end, new_images
from buysell_other_targets
on conflict (product_id) do update
  set new_name = excluded.new_name,
      new_category = excluded.new_category,
      new_audience = excluded.new_audience,
      new_status = excluded.new_status,
      new_description = excluded.new_description,
      old_description = coalesce(public.other_category_review.old_description, excluded.old_description),
      new_image_url = excluded.new_image_url,
      new_images = excluded.new_images,
      old_image_url = coalesce(public.other_category_review.old_image_url, excluded.old_image_url),
      old_images = coalesce(public.other_category_review.old_images, excluded.old_images),
      reviewed_at = now();

-- Renaming is not a new listing: skip the per-row call to notify-new-product.
alter table public.products disable trigger on_product_published;

update public.products p
set name = t.new_name,
    category = t.new_category,
    audience = t.new_audience,
    status = t.new_status,
    description = coalesce(t.new_description, p.description),
    image_url = coalesce(t.new_image_url, p.image_url),
    images = coalesce(t.new_images, p.images)
from buysell_other_targets t
where t.id = p.id;

alter table public.products enable trigger on_product_published;

drop table buysell_other_targets;
drop table buysell_other_review;
