-- The products in "Other" on 11 December 2026, sorted and renamed.
--
-- 118 products had landed in Other since 4 December (WhatsApp imports
-- named after captions such as "On sales", "boxed" or "2 Pieces", because
-- the importer's AI was unavailable). Each was looked at photo by photo,
-- and frame by frame for videos:
--   fashion                                105
--   rejected (not products, or no photos)  6
--   electronics                            2
--   services                               2
--   home                                   1
--   beauty                                 1
--   phones                                 1
--
-- Rejected products no longer show: four had no photos or videos (one was a
-- pickup notice), and two were not products (a job vacancy post and a store
-- Christmas flyer). One watch listing the AI described as a pen gets a
-- description that matches its photos. The small-chops pack and the cake
-- packages go under Services (catering): there is no food category.
--
-- Every change is recorded in public.other_category_review. Running this
-- again changes nothing: only products still in Other are touched.
--
-- To undo:
--   alter table public.products disable trigger on_product_published;
--   update public.products p set name = r.old_name, category = r.old_category,
--          audience = r.old_audience, status = r.old_status,
--          description = coalesce(r.old_description, p.description)
--     from public.other_category_review r where r.product_id = p.id;
--   alter table public.products enable trigger on_product_published;

alter table public.other_category_review
  add column if not exists old_description text,
  add column if not exists new_description text;

drop table if exists buysell_other_review;
create temporary table buysell_other_review (
  id uuid primary key,
  category text not null,
  audience text,
  name text not null,
  status text,
  description text
);
insert into buysell_other_review (id, category, audience, name, status, description) values
  ('04d6c55a-8c49-45f8-8d7d-34de5ab2059d', 'fashion', null, 'Unidentified Item (No Photos)', 'rejected', null), -- 1. was: on sales
  ('12a44c3a-1879-46ed-9c90-87240023733a', 'fashion', 'unisex', 'Colour-Block Half-Zip Sweatshirt and Joggers Set (Black, Wine)', null, null), -- 2. was: On sales
  ('8ef7b142-01b4-45ec-bceb-133d82176d96', 'fashion', 'women', 'Women''s Ruffle Satin Kaftan Maxi Dress (Brown, Pink, Purple, Orange, Black)', null, null), -- 3. was: On sales Video audio transcript (may contain recognition err
  ('bded38b2-9905-43f3-afb2-b024a2758453', 'fashion', 'women', 'Women''s Waistcoat, Shirt and Trousers 3-Piece Set (Red, Blue, Orange, Black)', null, null), -- 4. was: On sales
  ('4038266e-a412-4bcf-84a6-727f76dca8ee', 'fashion', null, 'Unidentified Item (No Photos)', 'rejected', null), -- 5. was: On sales
  ('7cd418a8-12e4-4c13-ba36-a1542fe44ac8', 'fashion', 'women', 'Women''s Embellished and Logo Flat Slides (Assorted Colours)', null, null), -- 6. was: On sales
  ('2dd2b02c-1211-4e9a-8fdd-239a3138788f', 'services', null, 'Job Vacancy Post (Not a Product)', 'rejected', null), -- 7. was: *🚨URGENT VACANCY!🚨*
  ('020db538-1e50-4373-b7e5-44563bcd7876', 'fashion', 'women', 'Women''s Bell-Sleeve Top and Flared Trousers Set (Yellow, Wine, Navy)', null, null), -- 8. was: On sales
  ('f3b99588-7451-4635-b8a2-da5444972126', 'fashion', 'women', 'Women''s Ruched Clear-Heel Mules (White, Black, Silver)', null, null), -- 9. was: On sales
  ('96617f12-ee4f-41ff-8f0e-ab9ec2737ec7', 'fashion', 'women', 'Women''s Graphic Logo T-Shirts (Assorted Designs)', null, null), -- 10. was: On sales
  ('34387520-3885-43f4-b69b-c323f5896f3f', 'fashion', null, 'Unidentified Item (No Photos)', 'rejected', null), -- 11. was: On sales
  ('545b5c96-17a0-4f6f-98c5-8fb9e5f098de', 'fashion', 'women', 'Women''s Wide-Leg Sweatpants (Brown, Grey, Blue, Navy)', null, null), -- 12. was: On sales
  ('825ab9c8-b15c-45d1-9b11-bdaac2a0afa3', 'fashion', 'women', 'Women''s Waistcoat, Shirt and Trousers 3-Piece Set (Wine, Navy, Red, Blue, Orange)', null, null), -- 13. was: 3 in 1 Bundle
  ('04ba47ee-66c4-45f4-87a5-6236d62f4535', 'fashion', 'women', 'Women''s Graphic Logo T-Shirts and Crop Tees (Assorted)', null, null), -- 14. was: On sales
  ('05293903-b08a-4b34-8709-9d2039d0800e', 'fashion', 'women', 'Women''s Printed Wide-Leg Trousers (Blue, Navy, Black)', null, null), -- 15. was: On sales
  ('221b2765-1d9c-4c37-9136-f6f57878cb69', 'fashion', 'women', 'Women''s Chain-Strap Tote Bag (Black, Tan, Orange, Red, Beige)', null, null), -- 16. was: On sales
  ('19fb82e6-2945-4eeb-bf04-2e51e964e136', 'fashion', 'women', 'Women''s Quilted Bubble Top-Handle Bags (Assorted Colours)', null, null), -- 17. was: On sales
  ('aac26c95-b42b-40fb-80dc-6f09afa50f29', 'fashion', 'women', 'Women''s Quilted Bubble Vanity Bags (Purple, Mustard, Silver, Grey)', null, null), -- 18. was: On sales
  ('6fcc48b5-2479-4bbb-be86-625bd0adcec0', 'fashion', 'women', 'Women''s Ruched Clear-Heel Mules (White, Black, Silver)', null, null), -- 19. was: On sales
  ('7a9dc150-e2c4-4b48-b135-1f71b7ea00bf', 'fashion', 'women', 'Women''s Top-Handle Padlock Bags (Pink, Taupe, White, Red, Brown)', null, null), -- 20. was: On sales
  ('0ff95a70-6a2f-4d9b-b45a-614b5f92898f', 'fashion', 'women', 'Women''s Off-Shoulder Asymmetric Midi Dress (Brown, Blue)', null, null), -- 21. was: On sales
  ('7c02204f-c5b0-40cb-ac09-778567cadb12', 'fashion', 'women', 'Women''s Printed Pleated Shirt and Trousers Set (White, Green, Blue)', null, null), -- 22. was: On sales
  ('e38cfb77-57fa-4f36-bca7-169925009858', 'home', null, 'White TV Stand and Wall Unit', null, null), -- 23. was: Price
  ('4f59d3f0-bbd7-4892-bea6-bb5a41915d2e', 'fashion', 'women', 'Women''s Vanity Box Bags with Strap (Assorted Colours, Boxed)', null, null), -- 24. was: 17500 boxed
  ('a7d17a2e-452b-413f-9cbe-898e53afe47d', 'fashion', 'women', 'Monogram Top-Handle Bags (Boxed)', null, null), -- 25. was: boxed
  ('3778fb6a-3af4-4139-927e-c741ae482de7', 'fashion', 'women', 'Women''s Embossed Monogram Top-Handle Bags (Assorted Colours, Boxed)', null, null), -- 26. was: 17500 boxed
  ('b01ee2cf-baee-4f1f-b80e-ecad1cb9d1c5', 'fashion', 'women', 'Women''s Strappy Heeled Sandals (Sizes 37-41)', null, null), -- 27. was: 37-41
  ('5e3edf5a-a910-4b60-811c-76d010d96621', 'fashion', 'women', 'Women''s Graphic Wide-Leg Sweatpants (Black, Blue, Pink, Grey, Brown)', null, null), -- 28. was: On sales
  ('5b3f8756-c47d-481b-8369-d1e1ddc54bbc', 'fashion', 'women', 'Women''s Halter Corset Maxi Gown (Blue, Lilac, Red)', null, null), -- 29. was: On sales
  ('ec50c5ec-5ffe-43e5-abce-5330dbc254fc', 'fashion', 'women', 'Women''s Waistcoat, Shirt and Trousers 3-Piece Set (Red, Black, Orange, Navy, Blue)', null, null), -- 30. was: On sales
  ('1b77e659-b0a1-4f0c-9cec-c160479973de', 'fashion', 'women', 'Women''s Jersey V-Neck T-Shirt (Assorted Colours)', null, null), -- 31. was: On sales
  ('31608aef-9ff6-439e-86a1-cd8f58910eb6', 'fashion', 'women', 'Women''s Bowie Graphic T-Shirt (Black and Yellow)', null, null), -- 32. was: On sales
  ('27f4971b-6c24-488d-a1c5-ac78372fc83c', 'fashion', 'women', 'Women''s Flat Slides (Assorted Colours)', null, null), -- 33. was: Black 41
  ('4ebb28d0-4e01-48dc-8825-5f629df0ce2b', 'fashion', 'women', 'Women''s Collared Knit Top and Trousers Set (Wine)', null, null), -- 34. was: New in 🇨🇳
  ('7114b91a-b148-4dd2-a9d1-81dc8177d214', 'fashion', 'women', 'Women''s Halter Capri Jumpsuit (Navy)', null, null), -- 35. was: Ikweji 8500🇨🇳
  ('7fc86a75-3010-4ba4-9918-4704ad96173d', 'fashion', 'women', 'Women''s Pleated Top and Wide-Leg Trousers Set (Lime Green)', null, null), -- 36. was: Luxury 2pcs Set
  ('c335d164-eed1-4604-8c1c-fc7e2d1a5ed7', 'fashion', 'women', 'Women''s Printed Shirt and Wide-Leg Trousers Set (Black and White)', null, null), -- 37. was: 2pcs High Quality Items
  ('7cb8644e-ab7c-44ae-a583-aaa92c4ed7c2', 'fashion', 'women', 'Women''s Shirt and Trousers Set (Peach, Lime, Blue, Orange)', null, null), -- 38. was: Best seller restocked
  ('e143b85d-2e33-4a5c-8286-bc5d8220c847', 'fashion', 'women', 'Women''s Ruched Corset Maxi Dress (White, Wine)', null, null), -- 39. was: Luxury
  ('10881d81-e1c0-494d-976b-c9cdcca005c1', 'fashion', 'women', 'Women''s Striped Knit Bodycon Midi Dress (Multicolour)', null, null), -- 40. was: Restocked Multi-Color Items
  ('faf51110-4a6d-43e5-9424-13fd9e5efa48', 'fashion', 'women', 'Women''s Embroidered Top and Trousers Set (White, Brown, Blue, Black)', null, null), -- 41. was: Black White Brown Wine
  ('74b9786e-ff96-4107-a7d3-049d1664a0f7', 'fashion', 'women', 'Women''s Printed Striped Kaftan Maxi Dress (Blue, Sky Blue)', null, null), -- 42. was: Plus Pink Product
  ('6f26cae3-2eaa-4c27-8f55-555ef93f7cfc', 'fashion', 'women', 'Women''s 2-in-1 Chain Handbag Set (Assorted Colours)', null, null), -- 43. was: 2-in-1 Product
  ('4702d81b-0743-4498-bf3e-6cca55429dd3', 'fashion', 'women', 'Women''s Pouch Clutch Bags (Assorted Colours, Boxed)', null, null), -- 44. was: 18500 boxed
  ('bfb0529c-4227-4733-89ac-ad16aaeed430', 'fashion', 'women', 'Women''s Tank Top and Wide Shorts Set (Assorted Colours)', null, null), -- 45. was: . restocked ✍️
  ('ab1ec8ef-db7b-453a-9a31-8eaf4bf71ad3', 'fashion', 'women', 'Women''s Printed Wide-Leg Joggers (Assorted Colours)', null, null), -- 46. was: Item for Sale
  ('53a5ff8e-67e4-4427-a190-31515a08bdd7', 'fashion', 'women', 'Women''s Graphic T-Shirts (Assorted Designs)', null, null), -- 47. was: On sales
  ('9195c2d5-46f1-439c-a5da-7dafd505d898', 'fashion', 'women', 'Women''s High-Waist Flared Trousers (Grey, Brown, Green, Magenta)', null, null), -- 48. was: on sales
  ('919c2b2c-1670-4c6d-bd3e-b0c9e03e3f40', 'services', null, 'Store Christmas Sales Flyer (Not a Product)', 'rejected', null), -- 49. was: 🎉🎄🥁 DRUM ROLLS, PLEASE! 🥁🎄🎉
  ('897f9f90-b546-4fbe-bcdf-c2ce29f16d62', 'fashion', 'women', 'Women''s Floral Crop Top and Maxi Skirt Set', null, null), -- 50. was: 2pcs
  ('a905af40-794e-4766-8162-6f41aa90ecd0', 'beauty', 'unisex', 'Nivea Body Lotion with Free Roll-On (Combo)', null, null), -- 51. was: for this combo
  ('debc70b2-c7c4-4750-b0e0-76970a04c527', 'fashion', 'women', 'Women''s Quilted Clear-Heel Mules (Blue, Black)', null, null), -- 52. was: On sales
  ('53b6602e-5043-46c7-b261-945d32a4b445', 'fashion', 'men', 'Men''s Leather Loafers (Sizes 41-43)', null, null), -- 53. was: On sales
  ('d007467d-5bac-4458-914f-c582b9565b0e', 'fashion', 'women', 'Women''s Heeled Mules and Sandals (Sizes 37-41)', null, null), -- 54. was: 37-41
  ('414d865b-ce37-44be-95dc-805ba37a9e82', 'fashion', 'women', 'Women''s Printed Long-Sleeve Maxi Dress (Assorted Prints)', null, null), -- 55. was: On sales
  ('95d434d5-72e6-4890-8e77-77065076d900', 'fashion', 'men', 'Skeleton Chronograph Wristwatch (Brown, Blue Straps)', null, 'Men''s skeleton-dial chronograph wristwatch with a rubber strap, in brown or blue.'), -- 56. was: Montblanc Pen
  ('1686dc3d-abec-4ad7-89e5-545bfde1ed85', 'fashion', 'men', 'Men''s Oversized Graphic T-Shirt (White, Red, Lime, Black)', null, null), -- 57. was: Push out
  ('56741ae9-adda-49b1-981d-e30af4482ea5', 'phones', null, 'iPhone X to iPhone 11 128GB Swap Deal', null, null), -- 58. was: Swap from X to 11 128gb
  ('bdd7202c-06cd-4753-98e4-6aea2b6a6773', 'fashion', 'women', 'Women''s Top-Handle Handbags (Grade A, Boxed)', null, null), -- 59. was: Grade A Boxed Items (30 Pcs)
  ('0759c8d7-ec8d-46b8-8132-2c58024bc64d', 'fashion', 'women', 'Women''s Buckle Top-Handle Bags (Assorted Colours)', null, null), -- 60. was: Sales 15500 Big girls rush now o🔥
  ('27fc0ebd-1b07-4455-bb12-72c25bcbcf9b', 'fashion', 'women', 'Women''s Vanity Bags (Boxed)', null, null), -- 61. was: boxed
  ('fbddb06e-e67a-4cf0-8fa3-326974cf5f44', 'fashion', 'women', 'Women''s Quilted Top-Handle Flap Bags (Pink, Red, Gold)', null, null), -- 62. was: Sales 7000
  ('0ade6122-3088-479e-a925-26dcb55aeb4a', 'fashion', 'women', 'Women''s Buckle Crossbody Bag (Pink)', null, null), -- 63. was: Sales 6500
  ('0abe500b-abf4-45bf-932c-228de4587fc1', 'fashion', 'women', 'Women''s Padded Backpack with Charm (Black, Silver)', null, null), -- 64. was: Sales 6000 Also in silver
  ('502a1abe-5342-43a0-a960-e557eafe02d5', 'fashion', 'women', 'Women''s Cherry Print Tote Bag', null, null), -- 65. was: Sales 7000
  ('9070126f-a1a3-4511-b966-d94f5c4cd5ad', 'fashion', 'women', 'Women''s Wide-Leg Sweatpants (Blue, Brown, Ash)', null, null), -- 66. was: Also in ash
  ('2b54ea0e-f10b-4693-b411-2d5a08f8f43d', 'fashion', 'women', 'Women''s Tiered Ruffle Halter Maxi Dress (Pink, Yellow, White, Blue, Wine)', null, null), -- 67. was: All colors
  ('f0b547e9-771b-4e5a-a63b-96d96675eedb', 'fashion', 'women', 'Women''s Corset Cami Top and Leopard Capri Set (Pink, Blue)', null, null), -- 68. was: 2 Pcs
  ('73fdc51f-638c-477a-afca-736df4b0c513', 'fashion', 'men', 'Men''s Air Cushion Running Sneakers (Sizes 42-46)', null, null), -- 69. was: 42 to 46 26000
  ('0b47cf2c-d62f-4350-ba55-0b266abb6d57', 'fashion', 'men', 'Men''s Low-Top Sneakers (Sizes 42-47)', null, null), -- 70. was: Item 42-47
  ('c72af169-6494-45c4-a1ca-62c03bea767c', 'fashion', 'men', 'Men''s Low-Top Sneakers (Orange, Sizes 42-47)', null, null), -- 71. was: 42 to 47 21500
  ('e9db8321-0112-4b19-9f00-6357b4025b81', 'fashion', 'men', 'Men''s Low-Top Sneakers (Green and Cream)', null, null), -- 72. was: Unknown Item
  ('19c1d4d6-698b-4a61-9fe6-4a8cac815c8c', 'fashion', 'unisex', 'Low-Top Sneakers (Black)', null, null), -- 73. was: Unknown Item
  ('90fca5c5-e485-4350-808e-15b18c96dee6', 'fashion', 'women', 'Women''s Cap-Toe Slingback Flats (Sizes 37-42)', null, null), -- 74. was: Still available
  ('a2f21f80-4ebd-4382-be81-cc04fbc1791f', 'fashion', 'women', 'Women''s Ruched Ruffle Mini Dress (Black, Wine, Red, Brown, Blue)', null, null), -- 75. was: 2 Pieces
  ('62cc0f22-770c-4780-8380-04fb1d331869', 'fashion', 'women', 'Women''s Pink Polka Dot Top and Skirt Sets', null, null), -- 76. was: 2pcs
  ('5ea1d266-d411-4cd8-a8a4-b8a33ab13947', 'fashion', 'women', 'Women''s Tube Top and Trousers Set (Light Blue)', null, null), -- 77. was: 2 Pieces of Unspecified Item
  ('4dcee37b-f568-4de1-ab8e-0d6fd09b0719', 'fashion', 'women', 'Women''s Long-Sleeve Top and Leggings Set (Pink)', null, null), -- 78. was: 2pcs
  ('00db0dab-58b6-4fd2-8da6-7fa9a1108d35', 'fashion', 'women', 'Women''s Two-Piece Sets (Assorted Styles)', null, null), -- 79. was: 2 Pieces
  ('2ff6aff6-ae56-46dc-86b2-bfc1763822a3', 'fashion', 'women', 'Women''s Tube Top and Trousers Set (Wine)', null, null), -- 80. was: 2pcs
  ('d3adcbc9-6019-41fa-b75a-ff467c632e8d', 'services', null, 'Pickup Notice (Not a Product)', 'rejected', null), -- 81. was: You can start coming for pickup by 1pm
  ('bc25b450-aa9c-456b-9b58-5870e3628010', 'fashion', 'women', 'Women''s T-Shirt and Wide-Leg Trousers Set (Blue, Pink, Sizes M-XL)', null, null), -- 82. was: Mlxl
  ('e08f3ed9-84bc-4142-b279-40c94149695f', 'electronics', null, 'RAYNA AI Smart Glasses (1080p Camera, Open-Ear Audio)', null, null), -- 83. was: *RAYNA Ai Smart Glass*
  ('ab855e83-b33c-4870-9b47-43f6c84db599', 'fashion', 'women', 'Women''s Mini Satchel Bags (Assorted Colours, Boxed)', null, null), -- 84. was: 16500 boxed
  ('93a3b5fa-e58d-4557-a2c8-b2b754eb43f5', 'fashion', 'women', 'Women''s Printed Chain Crossbody Bags (Boxed)', null, null), -- 85. was: 11000 boxed
  ('d38e2274-97f0-4d37-8246-32b0125359f5', 'fashion', 'women', 'Women''s Pleated Pouch Bags (Gold, Red, Black, Brown, Boxed)', null, null), -- 86. was: Black Boxed Item
  ('73f03e5c-6546-4dea-9689-b559f7218d3a', 'fashion', 'women', 'Women''s Top-Handle Chain Bags (Assorted Colours, Boxed)', null, null), -- 87. was: boxed
  ('44250f9c-556c-4e8e-b6de-21ef5cd8b1c0', 'fashion', 'women', 'Women''s Crossbody Wallet Bags (Assorted Colours, Boxed)', null, null), -- 88. was: 13500 boxed
  ('d72af387-09a1-49d5-807c-18c16b60fdfd', 'fashion', 'women', 'Women''s Quilted Top-Handle Bag (Sky Blue)', null, null), -- 89. was: Sales
  ('73a08da4-2b17-4dad-8b2f-46c51a8e1637', 'fashion', 'women', 'Women''s Crossbody Bags (Silver, Red)', null, null), -- 90. was: Silver and Red Item
  ('a3ccfd4e-350f-49d9-88b4-417bd97a2c28', 'fashion', 'women', 'Women''s Buckle Top-Handle Bag (Red)', null, null), -- 91. was: Still very much available 15500
  ('67bb0d62-2a8d-4838-a2e4-bf955c5deee1', 'fashion', 'women', 'Women''s Buckle Top-Handle Bags (Assorted Colours)', null, null), -- 92. was: See what I’m giving u Don’t snooze on it 😂🔥🔥
  ('2f411d28-03fd-4e95-a982-709cce794c0d', 'fashion', 'women', 'Women''s Handbags (Assorted Styles)', null, null), -- 93. was: 6500 each
  ('6d7f21b6-29bb-4530-9a0b-9238482fb9ca', 'fashion', 'women', 'Women''s Quilted Mini Top-Handle Bags (Assorted Colours, Boxed)', null, null), -- 94. was: boxed
  ('37c0285d-c1aa-44e7-9efa-31b656c982e3', 'fashion', 'women', 'Women''s Knitted Mini Shoulder Bag (Sky Blue)', null, null), -- 95. was: 5500 Skyblue only
  ('e09e25c3-cee1-4a50-89cc-d06f94ab7a9b', 'fashion', 'women', 'Women''s East-West Top-Handle Bags (Assorted Colours)', null, null), -- 96. was: Brown White Pink
  ('9ae1c662-74d6-41bc-8f5c-1ff0e49a71b8', 'fashion', 'women', 'Women''s Large Chevron Print Tote Bag (Green)', null, null), -- 97. was: Big size 8000
  ('ea5cecd7-e8ab-4fd7-b9c7-e55aa101902b', 'fashion', 'women', 'Women''s Box Top-Handle Bags (Assorted Colours, Boxed)', null, null), -- 98. was: Boxed Item
  ('88f6e232-a17d-4c1f-bd96-287ea8dd5c24', 'fashion', 'women', 'Women''s Printed Mini Top-Handle Bags (Boxed)', null, null), -- 99. was: Boxed Item
  ('32387625-f44e-4a08-ad57-970dc5bac7c9', 'fashion', 'women', 'Women''s Top-Handle Bags with Strap (Assorted Colours, Boxed)', null, null), -- 100. was: Boxed Item
  ('e85cca28-7f06-4a6d-bc63-ffc774a1920f', 'fashion', 'women', 'Women''s Vanity Box Bags (Pink, Brown, White, Burgundy, Boxed)', null, null), -- 101. was: 14500 boxed Pink brown white burgundy brown
  ('3eb1dbf7-c486-44f8-b2c3-8dbab642e6f6', 'fashion', 'women', 'Women''s Halter Crop Top and Wide-Leg Trousers Set (Red, Pink)', null, null), -- 102. was: Red and Pink Item
  ('2dcc90f2-8cc0-460a-94a7-a89e7f6357b7', 'fashion', 'women', 'Women''s Maxi Shirt Dress (Blue, Navy, White, Lime)', null, null), -- 103. was: Best Seller Item
  ('fa122b7d-59e8-4003-a353-19434572855a', 'fashion', 'women', 'Women''s Corset Cami Top and Leopard Capri Set', null, null), -- 104. was: Main quality 11500🇨🇳
  ('1f87a63a-f6e1-464b-ab61-91a4a913e359', 'fashion', 'women', 'Women''s T-Shirt and Capri Leggings Set (Yellow, Brown)', null, null), -- 105. was: Item available in two colors
  ('7dd482a9-97c3-42e9-a41c-065222ba2832', 'electronics', null, 'Petrol Generator (Used, Working)', null, null), -- 106. was: Working Item
  ('cc7cecef-f5ea-498a-8140-9ed10986e5c6', 'fashion', 'women', 'Women''s Striped Knit Tops (Assorted)', null, null), -- 107. was: Restocked Item
  ('0f9506f2-7454-4cbf-84dd-2d628b6be3a7', 'fashion', 'women', 'Women''s Floral Print Denim Shorts', null, null), -- 108. was: Available in sizes
  ('71e735c6-1c32-4a2d-87dc-22be5a670c32', 'fashion', 'women', 'Women''s Printed Wide-Leg Jeans (Dark Blue, Light Blue)', null, null), -- 109. was: Item in Two Colors
  ('16f77080-5881-48c1-bcf8-e1167f0ea609', 'fashion', 'women', 'Women''s Flared Jeans (Blue)', null, null), -- 110. was: Available in sizes 14500
  ('e6d867b0-1b49-440d-9e34-cd363ffbcd79', 'fashion', 'women', 'Women''s Denim Jorts (Blue)', null, null), -- 111. was: So fooooiiinee😍😍😍😍 11500
  ('84afdf0b-63d3-453c-85ab-7ceacbe510c4', 'fashion', 'women', 'Women''s Wide-Leg Jeans (Light Blue)', null, null), -- 112. was: Available in sizes
  ('b212cae9-5d9e-4190-a947-6b068341d98e', 'fashion', 'women', 'Women''s Faded Denim Jorts', null, null), -- 113. was: Available in sizes 12j
  ('36261ef8-64fb-4da3-b614-180f5307e667', 'fashion', 'women', 'Women''s Printed Denim Shorts', null, null), -- 114. was: Ikweji
  ('018a539e-5d4f-4dcd-a6cd-cab1316b7297', 'services', null, 'Mi Chops Small Chops Pack (Samosa, Spring Rolls, Puff Puff)', null, null), -- 115. was: Mi Chops Small Pack: Samosa, Spring Rolls & Puff Puff
  ('52e06756-c834-4da6-84d7-25d18de49d7c', 'services', null, 'GB Cakes Matriculation Celebration Cake Packages', null, null), -- 116. was: Matriculation Celebration Cake Packages
  ('392f0077-740f-41b2-8179-20e18ce2bf51', 'fashion', 'women', 'Women''s Zirconia Pendant Necklaces (Assorted Designs)', null, null), -- 117. was: Zirconia
  ('2eefcdf5-9d05-4ae7-8352-9e5fafd9ae66', 'fashion', 'women', 'Women''s Graphic T-Shirts (Assorted Designs)', null, null); -- 118. was: each ☝️🇨🇳

-- Products touched here: those still in Other.
drop table if exists buysell_other_targets;
create temporary table buysell_other_targets as
select p.id, p.name, p.category, p.audience, p.status, p.description,
       r.name as new_name, r.category as new_category, r.audience as new_audience,
       coalesce(r.status, p.status) as new_status, r.description as new_description
from public.products p
join buysell_other_review r on r.id = p.id
where lower(btrim(coalesce(p.category, ''))) = 'other';

insert into public.other_category_review
  (product_id, old_name, old_category, old_audience, old_status, old_description,
   new_name, new_category, new_audience, new_status, new_description)
select id, name, category, audience, status, case when new_description is not null then description end,
       new_name, new_category, new_audience, new_status, new_description
from buysell_other_targets
on conflict (product_id) do update
  set new_name = excluded.new_name,
      new_category = excluded.new_category,
      new_audience = excluded.new_audience,
      new_status = excluded.new_status,
      new_description = excluded.new_description,
      old_description = coalesce(public.other_category_review.old_description, excluded.old_description),
      reviewed_at = now();

-- Renaming is not a new listing: skip the per-row call to notify-new-product.
alter table public.products disable trigger on_product_published;

update public.products p
set name = t.new_name,
    category = t.new_category,
    audience = t.new_audience,
    status = t.new_status,
    description = coalesce(t.new_description, p.description)
from buysell_other_targets t
where t.id = p.id;

alter table public.products enable trigger on_product_published;

drop table buysell_other_targets;
drop table buysell_other_review;
