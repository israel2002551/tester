-- The products in "Other" on 4 December 2026, sorted and renamed.
--
-- 310 products had piled up in Other since 21 November (WhatsApp imports
-- named after captions such as "On sales", "Sales price", "boxed" or
-- "2in1", because the importer's AI was unavailable). Each was looked at
-- photo by photo, and frame by frame for videos:
--   fashion                                263
--   rejected (not products, or no photos)  17
--   home                                   12
--   beauty                                 7
--   arts                                   5
--   electronics                            4
--   phones                                 2
--
-- Rejected products no longer show: ten had no photos or videos at all, and
-- seven were not products (event and store flyers, order notices, a payment
-- screenshot). Five listings whose descriptions the AI got wrong (a watch
-- described as a pen, tracksuits as an apartment, slides as palm oil) get a
-- description that matches their photos.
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
  ('49a13924-baca-413d-8416-e42a3da9fecf', 'phones', null, 'Bluetooth Selfie Stick Tripod', null, null), -- 1. was: 9500 onlyy
  ('c56446bd-e36f-4440-b8d6-615f2a2a17e2', 'phones', null, 'Selfie Stick Tripod with LED Fill Light', null, null), -- 2. was: onlyy
  ('9b797f18-460a-478c-a1c0-06b4782b10f3', 'services', null, 'Event Early-Bird Ticket Post (Not a Product)', 'rejected', null), -- 3. was: One of my bosses placed a discount on early bird tickets got
  ('81ab3f33-6873-416e-a8aa-3364af0932b3', 'fashion', 'women', 'Women''s Peplum Top and Wide-Leg Trousers Set with Flower Brooch', null, null), -- 4. was: Sales price
  ('615a91a2-18d4-441a-83bf-afd97c79df92', 'fashion', 'women', 'Women''s Belted Shirt and Wide-Leg Trousers Set (Red, Purple, Black, White, Blue)', null, null), -- 5. was: Sales price
  ('604d455c-9ecb-4ff1-acbd-fefdfa163345', 'fashion', 'women', 'Women''s NY Logo Fitted T-Shirt (Navy, Teal, Pink, Grey)', null, null), -- 6. was: Sales price
  ('07113c3e-e60c-4244-a73f-f6410d11ae21', 'fashion', 'women', 'Women''s Top and Wide-Leg Trousers Set (Black, Red, Olive)', null, null), -- 7. was: Sales price
  ('1ea1e1f3-86cc-43dc-9c9f-70cef0a80e96', 'fashion', 'women', 'Women''s Halter Cut-Out Maxi Dress (Black, Orange)', null, null), -- 8. was: Sales price
  ('b9255c3c-e4a5-4364-8b61-a6e4319f497f', 'fashion', 'women', 'Women''s Pink Halter Bubble Mini Dress', null, null), -- 9. was: Sales price Video audio transcript (may contain recognition 
  ('f7f2b49b-fdbf-4371-b0b5-3fbcf269a8ba', 'fashion', 'women', 'Women''s Bodycon and Skater Mini Dresses (Assorted)', null, null), -- 10. was: Sales price Video audio transcript (may contain recognition 
  ('de03de13-d051-4eb8-bb36-cf26f07f312c', 'fashion', 'women', 'Women''s White Printed Long-Sleeve Bodycon Mini Dress', null, null), -- 11. was: Sales price
  ('4547cf91-367b-4eda-9ae5-83411adbb6b8', 'fashion', 'women', 'Women''s Tube Top and Leopard Print Maxi Skirt Set', null, null), -- 12. was: Sales price
  ('822bedd4-3430-4d26-abf5-64dfea2c20d3', 'fashion', null, 'Unidentified Item (No Photos)', 'rejected', null), -- 13. was: On sales
  ('9b2ba831-30dc-4589-bcd5-b52ca55813ba', 'fashion', 'women', 'Women''s T-Shirt and Biker Shorts Set (Up and Down)', null, null), -- 14. was: Up and down
  ('92f92721-33d5-46cc-af11-1552b1858b46', 'fashion', 'women', 'Women''s Pink Corset Ruffle Maxi Gown', null, null), -- 15. was: Sales price Video audio transcript (may contain recognition 
  ('17f393d5-2f8e-4a5c-958f-0726b2613788', 'fashion', 'women', 'Women''s Spaghetti-Strap Bodycon Maxi Dress (Black, Brown, White, Blue)', null, null), -- 16. was: Sales price
  ('78255f7c-6596-4f4c-9bab-94051ea2cf3e', 'fashion', 'women', 'Women''s H-Strap Flat Slides (Assorted Colours)', null, null), -- 17. was: Sales price
  ('e4644898-5bba-46bd-b5fd-60879ba35a1e', 'fashion', 'women', 'Women''s Clear-Strap Perspex Heel Mules', null, null), -- 18. was: Sales price
  ('c11b1e8c-8711-4da3-9c10-0505fd6adb16', 'fashion', 'women', 'Women''s Floral Shirt and Wide-Leg Trousers Set (Yellow, Black, Blue, Pink)', null, null), -- 19. was: Sales price
  ('79234596-7bd7-46e5-a039-3dcc306d48f9', 'fashion', 'women', 'Women''s Bow Loafer Flats (Red, Nude, Black, Brown)', null, null), -- 20. was: Sales price
  ('72ec20fd-ce61-4693-97a4-ea538ac35bfd', 'fashion', 'women', 'Women''s Quilted Chain-Strap Tote Bag (Silver, Pink, Beige, Black)', null, null), -- 21. was: Sales
  ('aebf7541-cdf7-44c7-aea1-2a1cc3c82cbe', 'fashion', 'women', 'Women''s Quilted Top-Handle Bag (Cream, Tan, Black, White, Blue)', null, null), -- 22. was: Sales price
  ('0d0b7ff1-ca7b-4b44-b42c-1fddb1e788f0', 'fashion', 'women', 'Women''s 2-in-1 Quilted Handbag Set (Assorted Colours)', null, null), -- 23. was: 16500
  ('a2803c63-95b1-412f-8f91-c45c0c79f154', 'fashion', 'women', 'Monogram Crossbody Bags with Coloured Trim (Boxed)', null, null), -- 24. was: 12500 boxed
  ('8cb5105a-3b37-4611-94f4-0c5b0192ac33', 'fashion', 'women', 'Monogram Chain Wallet Bags (Boxed)', null, null), -- 25. was: 12500 boxed
  ('b1660133-31f9-4fd7-86ec-2087a5d07771', 'fashion', 'women', 'Women''s Mini Box Bags with Chain (Assorted Colours, Boxed)', null, null), -- 26. was: 12000 boxed
  ('7f3ba955-3a40-44a8-9c74-b1ebe310d6c7', 'fashion', 'women', 'Women''s Pouch Clutch Bags (Gold, Black, Silver, Boxed)', null, null), -- 27. was: 16000 boxed
  ('93a1e867-f426-475a-9e05-637b77fe4e85', 'fashion', 'women', 'Women''s 2-in-1 Tote Bag Set (Assorted Colours)', null, null), -- 28. was: 2in1….
  ('f87860a0-7084-4fe1-afd0-5435c46ffc8d', 'fashion', 'women', 'Women''s Top-Handle Flap Bags (Assorted Colours, Boxed)', null, null), -- 29. was: boxed
  ('a5fbad38-1e03-4874-8bbe-7fe03ab6f5c1', 'fashion', 'women', 'Women''s Ring-Handle Shoulder Bags (Assorted Colours, Boxed)', null, null), -- 30. was: 17000 boxed
  ('2a871e81-c30e-41f1-955b-02af3317b284', 'fashion', 'women', 'Women''s 2-in-1 Handbag Set (Assorted Colours)', null, null), -- 31. was: 2in1
  ('5bc24605-205a-463e-af67-c464f3cf1fce', 'fashion', 'women', 'Women''s 2-in-1 Top-Handle Bag Set (Assorted Colours)', null, null), -- 32. was: 2in1…18000
  ('6639e871-ebea-4f49-ab3a-3d3a4903ced8', 'fashion', 'women', 'Women''s 2-in-1 Handbag and Wallet Set (Assorted Colours)', null, null), -- 33. was: 2-in-1 Product
  ('fdde1615-4336-4ee6-ac10-f36c2bcb2f81', 'fashion', 'unisex', 'Monogram Duffel Bag and Backpack Set (Assorted Designs)', null, null), -- 34. was: ✅👆🏻
  ('12422af6-7503-450c-8f18-2953b057afcf', 'fashion', 'unisex', 'Orange Monogram Duffel Bag and Backpack', null, null), -- 35. was: 28500 each
  ('e96cb995-9042-444e-8530-4f290ab394fa', 'fashion', 'women', 'Women''s Top-Handle Padlock Bags (Assorted Colours, Boxed)', null, null), -- 36. was: boxed
  ('c23cf0f2-5809-4996-8903-692ff141d608', 'fashion', 'women', 'Women''s Vanity Case Crossbody Bags (Assorted Colours, Boxed)', null, null), -- 37. was: boxed
  ('dc056741-3c56-43fe-b112-cb1829804a7c', 'fashion', 'women', 'Women''s Embroidered Shirt and Wide-Leg Trousers Set (Light Blue)', null, null), -- 38. was: Luxury or nothing
  ('66f177e4-94be-4ff2-b0c3-036e70832a16', 'fashion', 'women', 'Women''s Striped Knit Top and Midi Skirt Set (Navy and White)', null, null), -- 39. was: Brown Red Blue Chinese Product
  ('44219d6b-1379-44c4-9767-32755719cec9', 'fashion', 'women', 'Women''s Polka Dot Ruffle Mini Dress (Yellow, White)', null, null), -- 40. was: White Yellow Blue Item
  ('ed442284-ca34-4f94-9e3c-5d950367cd18', 'fashion', 'women', 'Women''s Pink Smock Mini Dress', null, null), -- 41. was: New trend 🇨🇳
  ('e112acd5-e2d3-48da-9b71-0710a886abbe', 'fashion', 'women', 'Women''s Halter Neck Playsuit (Black, Red, Yellow)', null, null), -- 42. was: Ikweji 12500🇨🇳
  ('2b4d8ade-76ba-453a-b329-c33b0b8e8584', 'fashion', 'women', 'Women''s Butterfly Graphic T-Shirt', null, null), -- 43. was: Film the quality 😘 🇨🇳
  ('7c6129d1-4af3-4727-8520-d4c61e2a86b8', 'fashion', 'women', 'Women''s Open-Back Bell-Sleeve Mini Dress (Blue, Purple)', null, null), -- 44. was: 2 Pieces
  ('d0971925-4c04-4979-bad6-6055adf0164d', 'fashion', 'men', 'Poedagar Men''s Stainless Steel Watch (Black, Green, Silver, Blue Dials)', null, null), -- 45. was: Poedagar
  ('568a62f4-680d-431d-b619-c70f694a4af8', 'fashion', 'unisex', 'Matturi Stainless Steel Wristwatch', null, null), -- 46. was: Matturi
  ('4c1a4ca8-796d-4bdb-9fa2-85344fe3ab0a', 'fashion', 'women', 'Women''s Wristwatch and Bangle Sets', null, null), -- 47. was: Unspecified Item
  ('0dcb5b18-4cd5-4a3e-b2b9-32d7e9270639', 'services', null, 'Seller Sales Announcement (Not a Product)', 'rejected', null), -- 48. was: Good morning everyone
  ('818b7c0f-bc3e-4c49-9f7b-b63e9891a5a2', 'fashion', 'women', 'Women''s Polka Dot Tube Top and Maxi Skirt Set (Pink)', null, null), -- 49. was: 2 Pieces
  ('36603950-9971-47cf-a9b4-e53a395e86d2', 'services', null, 'Home Store Delivery Promotion (Not a Product)', 'rejected', null), -- 50. was: Hello, good morning.
  ('91179bc4-a064-4369-ae0e-b4b6ff91bdf6', 'fashion', 'women', 'Women''s T-Shirt and Bow Print Wide-Leg Trousers Set (Assorted)', null, null), -- 51. was: Discount
  ('2c7e4633-b3e2-413f-a56e-371534617e5f', 'home', null, 'Non-Stick Cookware Set with Utensils', null, null), -- 52. was: Complete Set
  ('2b41e142-b686-47b4-ad6b-270baa0ddee4', 'home', null, 'Rechargeable Mini Desk Fan with RGB Light', null, null), -- 53. was: Restock
  ('064dc59a-5f6e-4528-afa7-bda752478cdc', 'home', null, 'Boscon Sandwich Maker (BOS-SM800)', null, null), -- 54. was: Restocked
  ('ef7e8cae-22ab-4a4a-8d4b-70d2330d6b9c', 'beauty', 'unisex', 'Perfume Combo Gift Set', null, null), -- 55. was: Opeyemi Combo
  ('8393434c-d64b-48fb-ac85-d6b44c0d7f9a', 'fashion', 'women', 'Women''s Halter Ruffle Mini Dress (White, Wine, Black, Yellow)', null, null), -- 56. was: Sales price
  ('9e70dde6-4c45-4b09-ac1a-8eeb69007146', 'fashion', 'women', 'Women''s Polka Dot Shirt and Wide-Leg Trousers Set', null, null), -- 57. was: 2 Pcs
  ('a0c78d96-5b07-45f2-a41b-bb99bea2197a', 'fashion', 'women', 'Women''s Waistcoat, Shirt and Trousers 3-Piece Set (Black, Wine)', null, null), -- 58. was: 3 in 1 Bundle
  ('00b794a4-b877-4774-ba21-1a41ccf51631', 'fashion', 'women', 'Women''s Belted Shirt and Trousers Set (Lime, Purple, Green)', null, null), -- 59. was: Sales price
  ('a6f83df3-ad05-413d-af6e-beb6b18705d7', 'electronics', null, 'Smart Watch and Wireless Earbuds Combo', null, null), -- 60. was: Complete package 💯
  ('bc2d0802-cb3b-4284-b76d-bdbc9ccc81f0', 'services', null, 'Event Ticket Countdown Flyer (Not a Product)', 'rejected', null), -- 61. was: EARLY BIRD SOLD OUT!🚀
  ('d7d9c71b-37cc-4871-acca-706d8e13bd11', 'fashion', 'women', 'Women''s Two-Piece Sets and Bodysuits (Assorted Styles)', null, null), -- 62. was: Promo 10500 each 🇨🇳☝️
  ('1a139840-7fd2-4788-8ca7-fac63b3e3001', 'fashion', 'women', 'Women''s Denim Jackets and Wide-Leg Jeans (Assorted)', null, null), -- 63. was: 20500 each ☝️
  ('426a7e55-eb45-4b85-93e4-75586830c023', 'fashion', null, 'Unidentified Item, Sizes 26-36 (No Photos)', 'rejected', null), -- 64. was: 26 to 36
  ('fe17afe0-d552-415f-8dc4-89e8109b866f', 'fashion', 'women', 'Women''s Dresses, Jumpsuits and Sets (Assorted Styles)', null, null), -- 65. was: each ☝️
  ('7864dff6-9b27-4fcd-9bb1-e8fa248718b2', 'fashion', 'women', 'Women''s Mini Quilted Handbags', null, null), -- 66. was: Mini 7500
  ('a07291c4-25af-4dd1-9d84-8f0e45634491', 'fashion', 'women', 'Monogram Vanity Bags with Padlock (Boxed)', null, null), -- 67. was: boxed
  ('1bf16d14-3b27-4da6-8811-c99705095185', 'fashion', 'women', 'Women''s Tote Bag with Pouch (Purple, Boxed)', null, null), -- 68. was: 16000 boxed
  ('a3751e76-713e-4fa8-bb3f-6691729d8362', 'fashion', 'women', 'Monogram Tote Bags with Charm (Boxed)', null, null), -- 69. was: 16000 boxed
  ('0acea3e9-cb92-4651-b02d-ad322f92a2af', 'fashion', 'women', 'Women''s 2-in-1 Satchel Bag Set (Assorted Colours)', null, null), -- 70. was: 2-in-1 Product
  ('890e8619-62db-45a4-ae95-affaa5fb9a2c', 'fashion', 'women', 'Women''s 2-in-1 Top-Handle Bag Set (Assorted Colours)', null, null), -- 71. was: 2in1….19000
  ('41890838-10eb-4377-abe2-fd15e6a4b6f1', 'fashion', 'women', 'Women''s Quilted Chain Shoulder Bags (Assorted Colours, Boxed)', null, null), -- 72. was: Boxed Item
  ('9611a73c-ec8b-47f8-984d-be381e613597', 'fashion', 'women', 'Women''s Crop Top and Printed Culottes Set (Black, Blue, Pink)', null, null), -- 73. was: Discount price
  ('1440daf0-b406-41a7-9865-bb99fd54db82', 'fashion', 'women', 'Women''s Chain-Detail Flat Slides (Wine, Black, Mustard, Red)', null, null), -- 74. was: Discount price
  ('d85204b2-d563-4b1d-83df-ca0c1d3eb5e9', 'fashion', 'women', 'Women''s Quilted Flat Slides (Red, Wine, White, Yellow, Pink)', null, null), -- 75. was: Discount prices
  ('ba0073e3-19a2-420c-b33d-26355ef6d0da', 'fashion', 'women', 'Women''s Striped Fitted T-Shirt (Black and White)', null, null), -- 76. was: Discount prices
  ('f3b8d496-14ea-4231-bf26-4bab9a18dc6c', 'fashion', 'women', 'Women''s Collared Bodycon Midi Dress (Red, Navy, Blue)', null, null), -- 77. was: Discount
  ('fc6aff2a-ff2d-4307-b28e-a817ba4d59f3', 'fashion', 'women', 'Women''s Long-Sleeve Blouse (Purple, Brown, Pink)', null, null), -- 78. was: Sales price
  ('84b611a9-f302-4d9f-baf6-40c3a4688f7f', 'fashion', 'men', 'Men''s Watch and Bracelet Gift Set (Boxed)', null, 'Men''s wristwatch with a matching bracelet, in a gift box.'), -- 79. was: Montblanc Pen
  ('7bf689c4-ac11-4611-a7da-14601a7b4cb0', 'fashion', 'women', 'Women''s Lace-Up Wide-Leg Trousers (Pink, Orange, Red, Wine)', null, null), -- 80. was: Discount price
  ('9e7faa66-9d6a-43e4-88ef-af948f9ed620', 'fashion', 'women', 'Women''s Sleeveless Peplum Top and Wide-Leg Trousers Set (Pink, Orange, Purple, Blue)', null, null), -- 81. was: Sales price
  ('fee6186e-a0d9-4e61-a185-b3c260d435b0', 'fashion', 'women', 'Women''s Striped Shirt and Trousers Set (Pink, Blue, Red, Black)', null, null), -- 82. was: Sales price
  ('731e4fd2-ec73-4479-a953-9444a7316735', 'fashion', 'women', 'Women''s Burgundy Fitted Top and Trousers Set', null, null), -- 83. was: Sales price Video audio transcript (may contain recognition 
  ('6f7d4a4d-b821-414b-8910-d7ad20321c6e', 'fashion', 'women', 'Women''s Double-Breasted Blazer and Trousers Suit (Pink, Blue)', null, null), -- 84. was: Discount price
  ('fcfc20b9-2ba9-40be-83b1-9b4b7209a51f', 'fashion', 'women', 'Women''s Ribbed Crop Top and Flared Trousers Set (Blue, Brown, Black)', null, null), -- 85. was: 2 Pieces of Unspecified Item
  ('1e2845e7-3f11-43d6-b49b-d12f5142c652', 'fashion', 'women', 'Women''s Mini Dresses (Assorted Styles)', null, null), -- 86. was: Not on sales Video audio transcript (may contain recognition
  ('9708dcf7-f5d8-4920-8eea-09355658974d', 'fashion', 'women', 'Women''s Ruched Bodycon Dresses (Blue, Wine)', null, null), -- 87. was: Not on sales Video audio transcript (may contain recognition
  ('2f6a661c-0f7d-4a24-bec1-1ad27d729212', 'fashion', 'women', 'Women''s Ruched Bodycon Mini Dresses (Brown, Wine, White, Pink)', null, null), -- 88. was: Not on sales Video audio transcript (may contain recognition
  ('5b98ec7a-be15-49ea-9d33-7bd13456dcfb', 'fashion', 'women', 'Women''s Pink Polka Dot Top and Skirt Sets', null, null), -- 89. was: 2 Pieces
  ('80cc172a-97e9-43f3-bcf6-31a9ff7dec48', 'services', null, 'Event Ticket Countdown Flyer (Not a Product)', 'rejected', null), -- 90. was: EARLY BIRD SOLD OUT!🚀
  ('0bcf24e7-5edf-4915-ba7e-9393ff4f4a50', 'fashion', 'women', 'Women''s Lime Green Ruffle Mini Dress', null, null), -- 91. was: Sales price
  ('bec1f47b-f2e7-479a-985c-93ed94c5a0c1', 'home', null, 'Marble Dining Table with 4 Chairs', null, null), -- 92. was: Marketplace Item
  ('4e20727c-9532-44d9-823e-5ff7b97780b9', 'fashion', 'unisex', 'Chunky Platform Lace-Up Shoes (Black, Grey, Tan)', null, null), -- 93. was: Restocked
  ('9b9ed7fb-e602-465e-9813-562b532eccb5', 'fashion', 'unisex', 'Baggy Wide-Leg Jeans (Sizes 28-38)', null, null), -- 94. was: 28 to 38
  ('01ee098c-1f7f-4b2a-a948-0c91ea881cb6', 'fashion', 'women', 'Women''s Toe-Post Low-Heel Sandals (Assorted Colours)', null, null), -- 95. was: Sales price
  ('0eaa4759-f43e-4d9a-95c5-6aa2ba470544', 'fashion', 'women', 'Women''s Open-Back Bell-Sleeve Mini Dress (Blue, Purple)', null, null), -- 96. was: 2pcs
  ('15f88b11-4cb2-4da7-a507-7de27e871093', 'fashion', 'women', 'Women''s Off-Shoulder Long-Sleeve Jumpsuit (Black, White)', null, null), -- 97. was: Pay and get it on Saturday
  ('f314242d-8cbf-48e9-b732-79ef2c22fbcd', 'fashion', 'women', 'Women''s Polka Dot Tube Top and Maxi Skirt Set (Pink)', null, null), -- 98. was: 2 Pieces
  ('ab3c2fc5-ad8a-4a76-9835-3e7c17d6db32', 'fashion', 'men', 'Rick Men''s Sports Wristwatch (Green, Blue Straps)', null, 'Rick men''s sports wristwatch with a rubber strap, in green or blue.'), -- 99. was: Rick Rolling
  ('c87165bc-5970-4ef9-9637-c16ef1660ca3', 'fashion', 'kids', 'Girls'' Embellished Denim Shirt and Jeans Set (1-15 Years)', null, null), -- 100. was: 1 to 15 years
  ('90ed82bf-8c97-4ef9-9897-50f1c85bc869', 'fashion', null, 'Two-Piece Sets Notice (No Photos)', 'rejected', null), -- 101. was: 2pcs from 8-16k are mostly Nigeria made
  ('a596d267-2fe7-4cb3-afb2-0e9332425003', 'fashion', 'women', 'Women''s Wine Two-Piece Set', null, null), -- 102. was: 2pcs
  ('ac20fd6e-2c31-4a87-8770-1bd784a09831', 'fashion', 'women', 'Women''s Button-Detail Capri Jeans (Black, Blue)', null, null), -- 103. was: They are new not thrifted
  ('c94e2c5e-09a9-4e68-a84e-714e7e0bf6d9', 'fashion', 'women', 'Women''s One-Shoulder Crop Top and Ruched Maxi Skirt Set', null, null), -- 104. was: 2pcs
  ('a7e6b5cb-5ef8-434b-b116-4479ef140b42', 'fashion', 'women', 'Women''s Fitted Tops and T-Shirts (Assorted)', null, null), -- 105. was: each
  ('2fc07e4a-36a6-4d64-9805-e8109e22bacf', 'fashion', null, 'Two-Piece Sets Notice (No Photos)', 'rejected', null), -- 106. was: 2pcs from 8-16k are mostly Nigeria made
  ('28055f15-cac2-490c-bb6a-070b1653aa61', 'fashion', 'women', 'Women''s ''66'' Jersey T-Shirt (Yellow and Black)', null, null), -- 107. was: Discount price
  ('f3a013cc-8202-4637-b3f5-04182e8598c3', 'fashion', 'women', 'Women''s High-Waist Flared Trousers (Brown, Black)', null, null), -- 108. was: Discount price
  ('d29897d8-c021-416d-b63f-d8eeacf5ca2d', 'fashion', 'women', 'Women''s Polka Dot Puff-Sleeve Mini Dress (White, Black, Blue)', null, null), -- 109. was: Sales price
  ('09c7e1d7-01f3-4b01-80fa-ca29105dac13', 'fashion', 'women', 'Women''s Slides and Handbag Combo (White, Black, Wine)', null, null), -- 110. was: Combo
  ('8f5b6174-508d-43b3-b9cf-d6927bb6c22d', 'fashion', 'women', 'Women''s Quilted and Leather Tote Bags (Assorted Colours)', null, null), -- 111. was: Sales price
  ('7db5b569-9d4f-4744-b898-492a0015b724', 'fashion', 'kids', 'Kids'' High-Top Sneakers (Black/White, Brown, Blue)', null, null), -- 112. was: Black/white
  ('59009c05-b966-4a30-a93d-de3018e26048', 'fashion', 'men', 'Men''s Low-Top Sneakers (Sizes 41-46)', null, null), -- 113. was: Brown 40
  ('d5769ac4-201d-4f32-9185-787df13265bb', 'services', null, 'Payment Screenshot (Not a Product)', 'rejected', null), -- 114. was: Order for our 50ml vintage radio ✅✅✅‼️‼️‼️
  ('80692b10-23e8-4b83-8be9-67bf2ea571c1', 'fashion', 'unisex', 'Graphic Slogan T-Shirt (Red, White, Black, Pink, Brown)', null, null), -- 115. was: 8500 Red, white, Black, pink, brown
  ('e5a4171f-427d-4a3e-b66a-e454a0e187b9', 'fashion', 'women', 'Women''s Slingback Heels and Handbag Combo (White, Red, Black)', null, null), -- 116. was: Combo
  ('3831b632-6a7d-405b-8920-0504f9e80883', 'fashion', 'women', 'Women''s Slides and Handbag Combo (White, Black, Wine)', null, null), -- 117. was: Combo
  ('dbd90879-d82e-41d6-9908-1504f30a3fdd', 'fashion', 'women', 'Women''s Rectangular Stainless Steel Wristwatch', null, null), -- 118. was: For ladies
  ('16433520-d761-4a69-af28-86bd4f64b4c5', 'fashion', 'men', 'Skeleton Chronograph Leather-Strap Watch (Black, Silver, Rose Gold)', null, 'Men''s skeleton-dial chronograph watch on a leather strap, in black, silver or rose gold.'), -- 119. was: Montblanc Product
  ('69aa5f86-156e-4257-a7a1-e7a78e3d6c1e', 'fashion', 'men', 'Curren Digital Sports Watch (Black, Grey, Green)', null, null), -- 120. was: Curren
  ('70490c70-e315-41e9-b444-e7cc5fa1d5ee', 'fashion', 'women', 'Women''s Lilac Wide-Leg Drawstring Trousers', null, null), -- 121. was: 2pcs from 8-16k are mostly Nigeria made
  ('157e5fc9-c930-4214-8bc2-6fa82aed0fdb', 'fashion', null, 'Unidentified Item (No Photos)', 'rejected', null), -- 122. was: On sales
  ('7c363ebd-53ad-4642-a928-a6ed13c58ac9', 'fashion', 'women', 'Women''s Shirt and Wide-Leg Trousers Set (Pink, Purple, Brown, Wine)', null, null), -- 123. was: Discount price
  ('6e4d1beb-5b08-4a2b-add6-380814342101', 'fashion', 'women', 'Women''s Maxi Shirt Dresses and Bubble Mini Dresses (Assorted)', null, null), -- 124. was: Discount prices
  ('6ec08046-55e2-4f73-aea6-7e4b5159a55c', 'fashion', 'women', 'Women''s Batwing-Sleeve Ruched Jumpsuit (Orange, Green, Mustard, Purple, Pink)', null, null), -- 125. was: On sales
  ('2ab87344-7ea7-4667-bf9b-8bf5e90c3e49', 'fashion', 'women', 'Women''s Slides and Handbag Combo (Tan, Pink, Black, White)', null, null), -- 126. was: Combo
  ('57afd42b-86a9-4bdc-b7da-b75bf7b63832', 'fashion', 'women', 'Women''s Heeled Mules (Pink, Red, Black, White)', null, null), -- 127. was: Sales price
  ('2c06cdc7-e74e-4452-a961-284ebfc99b2d', 'fashion', 'women', 'Women''s Heeled Mules and Sandals (Assorted Styles)', null, null), -- 128. was: On sales
  ('4ffe084d-1047-490a-8161-4da08d990aea', 'fashion', 'women', 'Women''s Pleated Maxi Slip Dress (Assorted Colours)', null, null), -- 129. was: On sales
  ('58c1aa8d-432d-4da0-a2bd-fcf975fb1905', 'fashion', 'women', 'Women''s Printed Bodycon Maxi Dresses (Assorted)', null, null), -- 130. was: Foreign
  ('6ccdb21f-b670-4aff-8159-56ec144f4120', 'fashion', 'women', 'Women''s Bow-Neck Striped-Sleeve Midi Dress (Blue, Black, Red)', null, null), -- 131. was: Sales price
  ('96ce7fba-f09d-45df-b9c0-8e6f22fa94fe', 'fashion', 'women', 'Women''s Printed Wide-Leg Joggers (Red, Black)', null, null), -- 132. was: On sales
  ('23838e4b-0097-4836-8abf-2acb965defc4', 'fashion', 'women', 'Women''s Waistcoat, Shirt and Trousers 3-Piece Set (Red, Blue, Orange, Black)', null, null), -- 133. was: 3 in 1 Bundle
  ('ca86344c-94ce-4925-9087-bb617528016b', 'fashion', 'women', 'Women''s NYC Off-Shoulder Crop T-Shirt (Yellow, White, Red, Blue)', null, null), -- 134. was: On sales
  ('c556d51b-2b81-4b4b-882e-935ce72a0bff', 'fashion', 'women', 'Women''s Off-Shoulder Top and Wide-Leg Trousers Set (Blue, Black, Red)', null, null), -- 135. was: On sales
  ('c094a759-1228-46ad-be82-1015760928ed', 'fashion', 'unisex', 'Graphic Sweat Shorts (Assorted Colours)', null, null), -- 136. was: On sales
  ('64994da3-6138-40fe-9264-89d235731cbf', 'fashion', 'women', 'Women''s Bodycon Mini Dresses (Cream, Black)', null, null), -- 137. was: Discount price Pay and get on Saturday
  ('4cbbf3a6-5b0b-4d1f-9902-7ea7e72e3c9b', 'fashion', 'women', 'Women''s Rhinestone Strap Block-Heel Sandals (White, Gold, Silver, Black)', null, null), -- 138. was: Discount prices All new members are welcome
  ('fc157e77-7a38-41ee-964a-03a258daa58c', 'electronics', null, 'Kids'' Smart Watch (Pink, Without Box)', null, null), -- 139. was: Without box
  ('7d4481ba-28a6-480c-8fbb-6217fb778d6d', 'fashion', null, 'Two-Piece Sets Notice (No Photos)', 'rejected', null), -- 140. was: 2pcs from 8-16k are mostly Nigeria made
  ('690e06b3-fdc6-4006-8d0d-2a048d9ee9be', 'beauty', 'unisex', 'Perfume Combo (2 Bottles)', null, null), -- 141. was: Combo
  ('7e62657d-ce83-4837-96bc-2751b8493f56', 'fashion', 'women', 'Women''s One-Shoulder Top and Wide-Leg Trousers Set (Brown, Peach, Black)', null, null), -- 142. was: Sales price
  ('a5729bb5-8e89-4e15-9b8c-6e716b09bac0', 'fashion', 'women', 'Women''s Tank Top and Wide Culottes Set (Pink, Blue, Black, Grey)', null, null), -- 143. was: Sales price
  ('1af059e0-1fcd-4f44-9c18-b32edee6bcf1', 'fashion', 'women', 'Women''s T-Shirt and Wide-Leg Trousers Set (Magenta, Black, Blue)', null, null), -- 144. was: Discount price
  ('0cbff365-8391-4488-9f9b-2c23b81420b8', 'fashion', 'women', 'Women''s Crop Tank and Wide-Leg Trousers Set (Yellow, Royal Blue, Sky Blue)', null, null), -- 145. was: Yellow
  ('8b7b0d4e-8ece-4a9f-8647-0fba51191690', 'fashion', 'women', 'Women''s 4-in-1 Pyjama Set with Bonnet (Assorted Prints)', null, null), -- 146. was: 4 in 1 5500
  ('3f058bb5-3de2-4ac0-a3e4-b5620848fed7', 'fashion', 'women', 'Women''s Halter Ruffle Mini Dress (Wine, Yellow, Black)', null, null), -- 147. was: Sales price
  ('a9e33571-5658-4331-b8f4-3fbe10c76f20', 'fashion', 'women', 'Women''s Bow Print Wide-Leg Trousers (Black)', null, null), -- 148. was: Sales price
  ('c5ed7ffb-3af2-4784-b5b2-8cced599cf70', 'fashion', 'women', 'Women''s Wide-Leg Drawstring Trousers (Assorted Colours)', null, null), -- 149. was: On sales
  ('eddb883f-547f-4969-ad82-6ad3cccd8d1f', 'fashion', 'women', 'Women''s Waistcoat, Shirt and Trousers 3-Piece Set (Red, Orange, Black, Navy)', null, null), -- 150. was: 3 in 1 Bundle
  ('255cd43e-fa03-4967-b19b-2f80258b97f0', 'fashion', 'women', 'Women''s ''C'' Logo Crop T-Shirt (Yellow, Black, Pink)', null, null), -- 151. was: On sales Best seller
  ('9cf97826-f1e2-49ef-a821-36b76d6ef71f', 'fashion', 'women', 'Women''s Off-Shoulder Ruffle Mini Dress (Brown, Cream)', null, null), -- 152. was: On sales
  ('18b30f64-5a58-46ca-8267-ffbd7493f715', 'fashion', 'women', 'Women''s 3-Piece Tube Top, Ruffle Skirt and Jacket Set (Wine)', null, null), -- 153. was: 3 in 1 Bundle
  ('1e0344b4-ebf7-4849-a466-fbbf2b7b0ff4', 'fashion', 'women', 'Women''s Mustard Polka Dot Puff-Sleeve Mini Dress', null, null), -- 154. was: On sales
  ('6e2c011a-11bc-4141-ab39-bd64ce216ed4', 'fashion', 'women', 'Women''s Graphic Wide-Leg Sweatpants (Black, Grey, Cream)', null, null), -- 155. was: On sales
  ('42940537-267f-449b-ba46-408ce271e3f3', 'fashion', 'women', 'Women''s Waistcoat, Shirt and Trousers 3-Piece Set (Wine, Black)', null, null), -- 156. was: 3 in 1 Product
  ('76ba52be-3531-4e14-a071-d719ee5f8f08', 'fashion', 'women', 'Women''s Halter Top and Polka Dot Skirt Set (Pink, Red)', null, null), -- 157. was: On sales
  ('ebd92c7a-9cfe-4d44-9eff-6b9458d5b77f', 'fashion', 'women', 'Women''s Red Lounge Set and Polka Dot Halter Maxi Dress', null, null), -- 158. was: On sales
  ('de1dd171-0153-42a0-bcce-b126cbfc56e1', 'fashion', 'women', 'Women''s Flat Toe-Post Sandals (Sizes 37-41)', null, null), -- 159. was: Restocked
  ('6e20d3d1-c66b-40b2-8d90-6341e791c968', 'fashion', 'women', 'Women''s Floral Shirt and Wide-Leg Trousers Set (White, Black, Yellow, Blue)', null, null), -- 160. was: Discount price
  ('fd405ef6-4271-456e-b80a-32667cfef606', 'fashion', 'women', 'Women''s Logo Flat Slides (Assorted Colours)', null, null), -- 161. was: On sales
  ('90693093-95a1-4cce-8cc2-1b93e7a618ff', 'fashion', 'women', 'Women''s T-Shirt and Graphic Shorts Set (Assorted Colours)', null, null), -- 162. was: Color's
  ('2e59a6cb-d17a-4d6a-ab80-41f26ab9e968', 'fashion', 'women', 'Women''s Leopard Print Halter Top and Flared Trousers Set', null, null), -- 163. was: On sales
  ('f3523ff8-0a08-4cc4-b327-1a0efb7d0fc0', 'fashion', 'women', 'Women''s Striped Fitted T-Shirt (Navy, Pink, Red)', null, null), -- 164. was: On sales
  ('10d656dd-1566-4607-a1a1-cb3a2e364828', 'fashion', 'women', 'Women''s Tiered Ruffle Midi Dress (Green, White, Teal, Rust, Yellow)', null, null), -- 165. was: On sales
  ('6c58a4a9-c319-4497-89a8-064cae30cbe6', 'fashion', 'women', 'Women''s Halter A-Line Maxi Dress (Yellow, Black, Orange)', null, null), -- 166. was: On sales
  ('0ddd6203-8d1d-4297-8a93-9c2ba0129d9a', 'fashion', 'women', 'Women''s Waistcoat, Shirt and Trousers 3-Piece Set (Red, Orange, Black)', null, null), -- 167. was: On sales
  ('e2183fdc-ed77-4aa7-8364-14a6bca85ab7', 'fashion', 'women', 'Women''s Brown Lace-Up Wide-Leg Trousers', null, null), -- 168. was: Item for Sale
  ('f1d09375-9c3e-4d4d-8e0b-d75521c3e80a', 'fashion', 'women', 'Women''s Lace-Up Wide-Leg Trousers (Brown, Black)', null, null), -- 169. was: Black Item
  ('5bb29f34-736a-46f7-93b8-d1ec8a8afdb9', 'fashion', 'women', 'Women''s Graphic Wide Sweat Shorts (Red, Yellow, Black, Purple)', null, null), -- 170. was: Jort
  ('c90625f1-1a6b-4f9c-995e-1bf50ce7195f', 'fashion', 'unisex', 'Black and White Skate Sneakers', null, null), -- 171. was: . 39. To.
  ('2956598b-18ff-4e0e-81c1-d1bba40f19ce', 'fashion', 'men', 'Men''s High-Top Sneakers (Sizes 42-46)', null, null), -- 172. was: . 42. To. 46
  ('057fb05f-a352-44a1-af8a-37264c0316a2', 'beauty', 'women', 'Portable Heated Waist Belt for Period Cramp Relief', null, null), -- 173. was: On sales
  ('addbfa4e-cfef-4023-9d17-d542f849f8ba', 'beauty', 'women', 'Yum Yum Eau de Parfum', null, null), -- 174. was: Resellers
  ('849667e0-13d3-400c-a0c1-31f970549837', 'beauty', 'women', 'Yum Yum Eau de Parfum (Boxed)', null, null), -- 175. was: Available
  ('2964d0cd-062c-4f54-94a1-afa36a6ff5b1', 'fashion', 'unisex', 'Plaid-Trim Sweat Shorts (Grey, Black)', null, null), -- 176. was: On sales
  ('9c15453d-8ad4-4ec5-a2dd-7577e0256f9c', 'fashion', 'women', 'Women''s Pink Chunky Sneakers with Ribbon Laces (Sizes 38-43)', null, null), -- 177. was: 38 to 43
  ('53361f07-d386-416c-91e9-288c221f3b21', 'fashion', 'women', 'Women''s Chunky Sneakers (Sizes 38-42)', null, null), -- 178. was: 38 to 43
  ('2bf74b4a-5f4d-4c39-829d-d40a36a07484', 'fashion', 'women', 'Women''s Polka Dot Halter Maxi Dress (Black and White)', null, null), -- 179. was: On sales
  ('798766a8-519c-4637-92c6-a82740b221d1', 'fashion', 'women', 'Women''s Woven Heeled Mules (Black, White)', null, null), -- 180. was: Discount prices
  ('7ad05a80-2149-44ad-9ca8-7156bec72ad4', 'fashion', 'unisex', 'Silicone Strap Fashion Watch (White, Black, Pink, Grey)', null, null), -- 181. was: Each
  ('3901dc57-f7fe-485c-ba3d-3cd1b65ba35a', 'fashion', 'women', 'Teardrop Pendant Necklace and Earring Set (Gold, Silver)', null, null), -- 182. was: Set
  ('0662b39c-61ed-4fdc-9442-56c927ae832c', 'fashion', 'unisex', 'Chunky Sneakers (Sizes 38-47)', null, null), -- 183. was: 38__42__15000
  ('e27caf39-7ffe-464b-b574-76750ffb08b6', 'fashion', 'women', 'Women''s Floral Print Halter Maxi Dress (Pink and White)', null, null), -- 184. was: Foreign
  ('17bf0eaf-e144-4cd2-9564-cf74e133695c', 'fashion', 'women', 'Women''s Fitted Baby Tees (Assorted Designs)', null, null), -- 185. was: On sales
  ('8304955b-3ba6-4db0-a50f-cfe6a7630f74', 'fashion', 'women', 'Women''s Tote Bag with Pouch (Assorted Prints)', null, null), -- 186. was: Sales price
  ('cbe5de68-92c0-442a-b57e-99b5eb735260', 'fashion', 'women', 'Women''s Tote Bag with Bear Charm and Pouch (Assorted Colours)', null, null), -- 187. was: Mk payment and get immediately
  ('d0853c6b-733f-4e9d-857f-72e394f0c16f', 'fashion', 'women', 'Women''s Tote Bag with Bear Charm (Assorted Colours)', null, null), -- 188. was: Make payment and get it tomorrow
  ('1b5246fe-8a56-468a-82a1-528ecf7ed78c', 'fashion', 'women', 'Women''s Quilted Handbags (Assorted Styles, Boxed)', null, null), -- 189. was: Available for immediate pickup
  ('6a4430db-6cbb-47a3-898d-de99e4de4a92', 'fashion', 'women', 'Women''s Quilted Puffer Chain Bags (Assorted Colours, Boxed)', null, null), -- 190. was: Fully boxed
  ('403c4343-b3be-4e52-8bc8-2722d3422231', 'fashion', 'women', 'Women''s Dome Top-Handle Bags (Assorted)', null, null), -- 191. was: Available for immediate pickup
  ('a9d899dc-262e-4010-8fd7-4959963023d3', 'fashion', 'women', 'Women''s Denim Quilted Tote Bag Set', null, null), -- 192. was: Complete package 💯
  ('848add72-3e87-4106-a781-f786ab28216d', 'fashion', 'women', 'Women''s Mini Handbags (Assorted Styles)', null, null), -- 193. was: Available for immediate pickup
  ('d431faec-4004-4848-9f14-3c36af8138f9', 'fashion', 'women', 'Women''s ''66'' Jersey V-Neck T-Shirt (Assorted Colours)', null, null), -- 194. was: Sales price
  ('d457cb4b-1878-4912-a683-752691ae537b', 'fashion', 'women', 'Women''s T-Shirt and Midi Skirt Set with Leopard Trim (Blue, Brown, Wine, Navy)', null, null), -- 195. was: Landed
  ('31e6172b-f026-43d5-800a-76898c0b8766', 'fashion', 'women', 'Women''s Embellished Top and Leopard Print Trousers Set', null, null), -- 196. was: Brown white black 23500
  ('a002f015-3d66-438c-9584-4d9ea5830e27', 'fashion', 'women', 'Women''s Zip-Front Crop Top and Capri Set (Pink, Yellow)', null, null), -- 197. was: Pink and Yellow Item
  ('4ad11c80-bff1-4733-9459-dd429682a8ab', 'fashion', 'women', 'Women''s Halter Crop Top and Wide-Leg Trousers Set (Red, Pink)', null, null), -- 198. was: Red and Pink Item
  ('49880413-573e-4b7b-b175-abe6819d0187', 'fashion', 'women', 'Women''s Striped Knit Top and Midi Skirt Set (Pink, Brown, Navy)', null, null), -- 199. was: Available in colors
  ('7c897239-86a5-40d1-b2ba-dc257a08cc69', 'fashion', 'women', 'Women''s Monogram Print Shirt and Trousers Set (Blue, Black, Wine, Brown, Pink)', null, null), -- 200. was: Best seller restocked 13500🇨🇳
  ('8a872a60-9163-437c-9364-7033cf731db2', 'fashion', 'women', 'Women''s Oversized Shirt and Wide-Leg Trousers Set (Rust)', null, null), -- 201. was: Multi-Color Item
  ('d4733942-71bf-4e7a-996c-1c044398b654', 'fashion', 'women', 'Women''s Pleated T-Shirt Maxi Dress (Mint Green)', null, null), -- 202. was: Best seller restocked 🇨🇳
  ('1d609e62-4188-4f22-99d1-71b3f0b17b26', 'fashion', 'women', 'Women''s Smock Mini Dress (Pink, Yellow, Blue)', null, null), -- 203. was: Pink Yellow Blue Item
  ('74f799f2-d951-4481-8fe9-fd1e59c1259a', 'fashion', 'women', 'Women''s Ribbed Crop Top and Leggings Set (Yellow)', null, null), -- 204. was: Restocked 🇨🇳
  ('1e2f45ac-0545-4f97-81c3-3f69950576d4', 'fashion', 'women', 'Women''s Oversized Shirt and Wide-Leg Trousers Set (Olive Green)', null, null), -- 205. was: Very calm color 13500🇨🇳
  ('791646bd-bf8a-4089-b591-c12e6d4c369c', 'fashion', 'women', 'Women''s Striped Polo Bodycon Midi Dress', null, null), -- 206. was: Available in Colors
  ('edc58855-6a4e-411d-92c9-ce904391c642', 'fashion', 'women', 'Women''s Polo Shirt and Wide-Leg Trousers Set (Lime, Brown)', null, null), -- 207. was: Available in colors
  ('25a1df63-0517-49ae-9ff8-57c0153f1bab', 'fashion', 'women', 'Women''s Plain White T-Shirts (Bundle)', null, null), -- 208. was: Bundle
  ('a8bb1d57-968d-42c4-bd22-78ea8883a8a1', 'fashion', 'women', 'Women''s Plain Brown T-Shirts (Bundle of 5)', null, null), -- 209. was: From 5 bundles
  ('82c88028-4eb7-488a-be93-b0ca4ae82048', 'fashion', 'women', 'Women''s Floral Print Shirt and Shorts Set (White, Pink)', null, null), -- 210. was: Quality Choke
  ('673bc7ee-5466-4d28-b9fc-dcc9922ba802', 'fashion', 'women', 'Women''s Button-Front Midi Shirt Dress (Beige, Orange, Yellow, Navy)', null, null), -- 211. was: Multi-Color Product
  ('de42889e-f6cb-4a0d-b1f1-eb98eed0eece', 'fashion', 'women', 'Women''s Striped Bodycon Midi Dress (Red and White)', null, null), -- 212. was: Multi-Color Item
  ('a59561cc-f688-443b-8cfd-729293f544b9', 'fashion', 'women', 'Women''s Colour-Block Polo Bodycon Dress (Pink and White)', null, null), -- 213. was: Available in colors 9800🇨🇳
  ('6cb94cdc-88ad-4389-883e-9a621435acbe', 'fashion', 'women', 'Women''s Striped Polo Bodycon Midi Dress (Brown, Red and White)', null, null), -- 214. was: Available in colors
  ('dc44a9fc-8c66-447d-a71d-cd9e406675fe', 'fashion', 'women', 'Women''s Striped Bodycon Dresses (Black and White, Blue, Pink)', null, null), -- 215. was: On sales
  ('114f3b63-27a6-42ca-8189-cba154010d60', 'fashion', 'women', 'Women''s Satin One-Shoulder Top and Wide-Leg Trousers Set (Pink, Brown, Black, Beige)', null, null), -- 216. was: On sales
  ('20da2ccd-53ef-4f97-89e5-8593d3465c55', 'fashion', 'women', 'Women''s Striped Crop Top and Leggings Set', null, null), -- 217. was: Foreign Used Item
  ('8d5515ef-70f9-4012-a053-d3d909f2654f', 'fashion', 'men', 'Men''s Boxer Shorts (3-in-1 Pack)', null, null), -- 218. was: 3in1 ……5700
  ('7856e9a7-5a08-4840-a94e-afda7881849b', 'fashion', 'women', 'Women''s Oversized T-Shirt and Shorts Set (Assorted Colours)', null, null), -- 219. was: On sales
  ('73ef5d49-aea2-4460-a15f-d4069754966b', 'fashion', 'women', 'Women''s Peplum Top and Maxi Skirt Set (Light Blue)', null, null), -- 220. was: On sales
  ('9daec0e8-26d9-4b05-a8a1-c0d13b308205', 'fashion', 'women', 'Women''s Lace-Back Shirt and Wide-Leg Trousers Set (Orange, Beige, Pink, Blue)', null, null), -- 221. was: on sales
  ('29cc4678-e9f2-48b1-bb3d-414812a631a0', 'fashion', 'women', 'Women''s Off-Shoulder Crop Top and Maxi Skirt Set (Red, White, Pink)', null, null), -- 222. was: on sales
  ('bfcf9327-11d9-4f7e-a5dd-672a936f388c', 'fashion', 'women', 'Women''s Fitted Jacket and Wide-Leg Trousers Set (Cream, Blue, Lilac)', null, null), -- 223. was: On sales
  ('5f47baa0-e599-4c48-b4fc-7c35df1aed13', 'fashion', 'women', 'Women''s Printed Pyjama Romper with Bonnet (Assorted Prints)', null, null), -- 224. was: On sales
  ('3d2fd5cd-66d7-4592-97e5-1d60a2aafde3', 'fashion', 'women', 'Women''s Printed Shirt and Wide-Leg Trousers Set (Black, White, Orange)', null, null), -- 225. was: On sales
  ('8db8da47-5d27-4df5-80a2-e0c9068090e3', 'fashion', 'women', 'Women''s Ruffle Satin Kaftan Maxi Dress (Orange, Purple, Black, Wine, White)', null, null), -- 226. was: On sales Video audio transcript (may contain recognition err
  ('8781423b-2204-4f8f-8497-fe2d8670ed44', 'home', null, 'Sandwich Maker', null, null), -- 227. was: Sand Wish Maker
  ('056499ea-0f24-4ec7-b686-5a0fc2145d46', 'electronics', null, 'Senwei Petrol Generator (Barely Used)', null, null), -- 228. was: Barely used
  ('d8a77dce-b07a-47b0-8da3-ad0ae32e1d8b', 'home', null, 'Rechargeable Folding Stand Fan (White, Black, Blue, Pink)', null, null), -- 229. was: Restocked Items in All Colors
  ('f294895f-51fe-44d7-8aff-f19e026907ef', 'fashion', 'women', 'Women''s Open-Back Bell-Sleeve Mini Dress (Purple, Blue)', null, null), -- 230. was: 2 Pieces
  ('1f52efae-7fba-4887-ad19-e0c2fe09a673', 'fashion', 'women', 'Women''s Tracksuit Sets (Pink, Navy)', null, 'Women''s two-piece tracksuit sets: a pink top and trousers, and a navy zip jacket and trousers.'), -- 231. was: Luxury 2 Bedroom Apartment
  ('f793364c-ef72-477d-bb72-ba89f33b8a37', 'fashion', 'women', 'Women''s T-Shirt and Cargo Joggers Set (Red, Pink, Brown, Black)', null, null), -- 232. was: On sales
  ('c4b9b556-6dae-47a0-bebe-d66f5842854a', 'fashion', 'women', 'Women''s Corset Cami Top and Leopard Capri Set (Pink, Blue)', null, null), -- 233. was: 2pcs
  ('59561c09-ac9b-476b-915f-31c79abab81b', 'fashion', 'women', 'Women''s Red Halter-Neck Fringe Maxi Dress', null, null), -- 234. was: On sales Video audio transcript (may contain recognition err
  ('7f1e34ab-c993-4d26-876b-9c813b4bbee2', 'services', null, 'Store December Promo Flyer (Not a Product)', 'rejected', null), -- 235. was: Our December sales are here oh 🎉🔥🔥
  ('b63a7237-b239-453a-8327-9e84dd350ace', 'fashion', 'women', 'Women''s T-Shirt and Biker Shorts Set (Up and Down)', null, null), -- 236. was: Up and down
  ('9946ab6a-2c38-41da-b27d-9ec2199dc132', 'fashion', 'women', 'Women''s Crop Top and Mini Skirt Sets (White, Black, Red, Pink)', null, null), -- 237. was: 2 Pieces
  ('87123059-98e3-4b94-ad9a-4e579d1a1f06', 'services', null, 'BUYSELL New Month Greeting (Not a Product)', 'rejected', null), -- 238. was: 🎉✨ HAPPY NEW MONTH FROM BUYSELL! 💚
  ('7575c4ba-6639-48a6-a905-d3187448350f', 'fashion', 'women', 'Women''s Hoodie and Sweatpants Set (Pink, Sizes M-XL)', null, null), -- 239. was: 🇨🇳 M l xl
  ('f75a5623-bbd4-423a-b602-ca9ab2e282cf', 'fashion', 'women', 'Women''s Hoodie and Sweatpants Set (Grey, Sizes M-XL)', null, null), -- 240. was: 🇨🇳 M,l,xl
  ('0c95891e-607f-4d8a-befd-66b9093cc054', 'fashion', 'women', 'Women''s Track Jacket and Wide-Leg Trousers Set (Navy, Sizes M-XL)', null, null), -- 241. was: Two piece wear M l xl🇨🇳
  ('c3b98f7c-fff1-4a4f-8152-962dbb11bed6', 'fashion', 'women', 'Women''s NY Top and Skirt Set and Off-Shoulder Lounge Set (Black, Red)', null, null), -- 242. was: Discount price
  ('8a4062b8-03c6-4371-b546-c7ab610a8bbc', 'fashion', 'women', 'Women''s Fitted Top and Flared Trousers Sets (Assorted Colours)', null, null), -- 243. was: 2 Pcs Product
  ('b3b05f3e-c7e4-4959-a6f6-10b31f6896a0', 'fashion', 'women', 'Women''s Long-Sleeve Top and Flared Trousers Set (Black and Pink)', null, null), -- 244. was: 2 Pieces
  ('891152bc-1a2b-4033-b588-e936582485b3', 'fashion', 'women', 'Women''s One-Shoulder Top and Shorts Set (Wine, Pink, Black, Leopard)', null, null), -- 245. was: 2 Pieces
  ('dcff5e00-8f46-47da-ae85-15f05978b4fa', 'fashion', 'women', 'Women''s Crop Top and Flared Trousers Set (Wine, Blue, Brown, Black, Pink)', null, null), -- 246. was: 2 Pieces
  ('6cdfa495-1b8a-415e-bcb9-a1aadeedb4ef', 'fashion', 'women', 'Women''s Chain-Strap Tote Bag (Black, Tan, Orange, Red, Beige)', null, null), -- 247. was: On sales
  ('f3ab6a77-654a-4d45-b22d-e3883ecdec9a', 'fashion', 'women', 'Women''s Printed Tote Bag with Pouch (Assorted Prints)', null, null), -- 248. was: On sales
  ('34d81fd1-c3dc-4c41-8fc6-0ff61cb5cefb', 'fashion', 'women', 'Women''s Graphic Logo T-Shirts (Assorted Designs)', null, null), -- 249. was: On sales
  ('78bf7c57-0e12-4755-8992-ebf2bc31fbfd', 'fashion', 'women', 'Women''s Check and Monogram Tote Bags with Pouch', null, null), -- 250. was: On sales
  ('fce8caf7-4bca-4e19-8d49-2dd0f3f18499', 'fashion', 'women', 'Women''s 2-in-1 Quilted Mini Flap Bag Set (Assorted Colours)', null, null), -- 251. was: 2in1 …….19500
  ('cd857a49-d0c3-45fd-9be3-50d59079e72d', 'fashion', 'women', 'Monogram 2-in-1 Tote Bag Set', null, null), -- 252. was: 2in1….
  ('e7e8b895-b5ab-49e9-a9ea-9cc7b10af494', 'fashion', 'women', 'Women''s Polka Dot Smocked Midi Dress (Red, Yellow, Pink)', null, null), -- 253. was: Multicolour Item
  ('19a05861-0f9b-4a28-be50-856288568cea', 'home', null, 'Artificial Sunflower Stems', null, null), -- 254. was: Each flower
  ('3b860ae8-dfd5-4a0a-9763-04f37b726b9d', 'fashion', 'women', 'Women''s Printed High-Low Top and Leggings Set (Assorted Prints)', null, null), -- 255. was: 2 Pieces
  ('0ff179c0-7722-4f70-904c-0c22f4043803', 'fashion', 'women', 'Women''s Printed Pleated Shirt and Trousers Set (Assorted Prints)', null, null), -- 256. was: On sales
  ('8f4c8388-1808-47fb-96cc-e09b5a764d04', 'fashion', 'women', 'Women''s Tiered Ruffle Halter Maxi Dress (Pink, Yellow, White, Blue, Wine)', null, null), -- 257. was: On sales
  ('481830f4-4599-451a-8f49-b587ffd5836f', 'fashion', 'women', 'Women''s Oversized Jacket and Trousers Set (Brown, Beige)', null, null), -- 258. was: On sales
  ('e6b1eca7-2784-4137-bddb-a31165e88034', 'fashion', 'women', 'Women''s Off-Shoulder Top and Wide-Leg Trousers Set (Blue, Black)', null, null), -- 259. was: On sales
  ('3ff109c8-01a3-48fb-b984-5c976344fc8a', 'fashion', 'women', 'Women''s Halter Corset Maxi Gown (Blue, Lilac, Red)', null, null), -- 260. was: On sales
  ('797db45f-b17c-4095-80b0-e4139666c3fc', 'fashion', 'women', 'Women''s Lace-Up Wide-Leg Trousers (Black, Pink)', null, null), -- 261. was: On sales
  ('d32fca7a-500e-4512-832a-63a9287eed74', 'fashion', 'women', 'Women''s Top-Handle Handbags (Assorted Colours, Boxed)', null, null), -- 262. was: Fully Boxed Item
  ('2c2635a6-30a4-4ddf-bc41-19237e9e6ef7', 'fashion', 'women', 'Women''s Quilted and Top-Handle Handbags (Assorted, Boxed)', null, null), -- 263. was: Fully Boxed Item
  ('24f141f9-6bca-47f7-9636-e92bcf150b16', 'fashion', 'women', 'Women''s Striped Knit Top and Shorts Set (Assorted Stripes)', null, null), -- 264. was: On sales
  ('a9cfffb2-2a0e-4e83-8ce0-929ae79056af', 'fashion', 'women', 'Women''s Off-Shoulder Ruffle Mini Dress (Brown, Cream)', null, null), -- 265. was: On sales
  ('083f0db7-3a9e-4ec4-9237-3b27128b8d6f', 'fashion', 'women', 'Women''s Tank Top and Graphic Wide Shorts Set (Assorted)', null, null), -- 266. was: On sales
  ('83916c67-5835-4b38-943e-425a704adf27', 'fashion', 'women', 'Women''s Lace-Up Wide-Leg Trousers (Blue, Brown, Black, Grey)', null, null), -- 267. was: On sales
  ('d139cd4b-2b5a-458d-b079-94af5b1e89b2', 'home', null, 'Rechargeable Folding Stand Fan', null, null), -- 268. was: Best seller restocked
  ('4c53b59d-8f64-49c6-969c-1dc89297bd38', 'fashion', 'women', 'Women''s Polka Dot Wide-Leg Trousers (Black)', null, null), -- 269. was: On sales
  ('51e2bb70-57a1-44d0-8820-89f9a136b9a4', 'fashion', 'women', 'Women''s Keyhole Halter Ruched Mini Dress (Wine, Lime)', null, null), -- 270. was: On sales
  ('c916a061-8905-4afc-adb4-e72de1600470', 'fashion', 'women', 'Women''s Piped Crop Top and Midi Skirt Set (Brown)', null, null), -- 271. was: 2pcs
  ('4f6bb612-3f63-4984-8256-4cbbbab55c23', 'fashion', 'women', 'Women''s Chain-Strap Tote Bag (Black, Tan, Orange, Red, Beige)', null, null), -- 272. was: On sales
  ('b85cb1e9-1efa-4e41-9664-00c26780fbda', 'fashion', 'women', 'Women''s Polka Dot Halter Ruffle Maxi Dress (White, Black)', null, null), -- 273. was: On sales
  ('65c90749-13c0-4e6f-97c7-e2f1c02ead1b', 'fashion', 'women', 'Women''s Heeled Mules and Sandals (Assorted Styles)', null, null), -- 274. was: On sales
  ('a79be94d-1112-45d8-bba6-a42ac051be3a', 'fashion', 'women', 'Women''s Heartbeat Print T-Shirt (White with Red Trim)', null, null), -- 275. was: On sales
  ('5c345814-8bce-48ea-bb01-1b41c242235e', 'fashion', null, 'Two-Piece Sets Notice (No Photos)', 'rejected', null), -- 276. was: 2pcs from 8-16k are mostly Nigeria made
  ('9954c0af-783b-47d9-b4d8-b6a0e329f5b2', 'home', null, 'Rechargeable Folding Stand Fan', null, null), -- 277. was: On sales Video audio transcript (may contain recognition err
  ('33b1ff1a-f13c-49c0-adc4-75892a7c9b54', 'fashion', 'men', 'Men''s Double-Strap Slides (Sizes 40-45)', null, null), -- 278. was: Best Seller Item
  ('e30cc2e9-2856-46db-adfd-e257b76c47d4', 'fashion', 'men', 'Poedagar Men''s Leather-Strap Watch (Boxed)', null, null), -- 279. was: Poedagar
  ('c5056c7d-aa7e-481f-8645-0af9d04aa7f6', 'fashion', 'men', 'Poedagar Men''s Two-Tone Stainless Steel Watch (Boxed)', null, null), -- 280. was: Poedagar
  ('5015c86f-8c87-407d-a50c-f93f6b9591c7', 'fashion', 'women', 'Women''s Crop Top and Skater Mini Skirt Set (Black)', null, null), -- 281. was: 2 Pieces
  ('b9b5412f-dcf8-4fcf-9cb7-549a50f7a3da', 'fashion', 'women', 'Women''s Halter Crop Top and Mini Skirt Set (Pink, Red)', null, null), -- 282. was: 2pcs
  ('e0f80b12-09f7-4ddb-b93d-5d41fbdcbaeb', 'fashion', 'women', 'Women''s Crop Top and Slit Maxi Skirt Set (Yellow)', null, null), -- 283. was: 2pcs
  ('0d62f3db-25cd-4866-879d-248406adf1f2', 'services', null, 'Seller Order Deadline Notice (Not a Product)', 'rejected', null), -- 284. was: Any order after today is till next weekend @all
  ('43b00fd4-5b4b-4146-bdb3-3fece8c0e878', 'fashion', 'women', 'Women''s Box Bags with Chain (Assorted Colours, Boxed)', null, null), -- 285. was: 17500 boxed
  ('b5849891-9461-4a04-b88a-5cddcbeb33d9', 'fashion', 'women', 'Women''s Quilted Pillow Bags (Assorted Colours, Boxed)', null, null), -- 286. was: 16500 boxed
  ('652d6d11-d893-4f2a-9267-a4a059dc9f18', 'fashion', 'women', 'Women''s Printed Vanity Bags (Cherry and Floral, Boxed)', null, null), -- 287. was: boxed
  ('6a9b9fe6-0f80-4ea9-9f2c-48773f219591', 'fashion', 'women', 'Women''s Top-Handle Lock Bags (Assorted Colours, Boxed)', null, null), -- 288. was: Boxed Item
  ('37144f24-c7b8-4f96-b355-6f26868becae', 'fashion', 'women', 'Women''s Croc-Effect Top-Handle Bags (Assorted Colours, Boxed)', null, null), -- 289. was: boxed
  ('c2429a4b-35f7-4f18-934c-1597f1e13dcb', 'electronics', null, 'Senwei Petrol Generator (Barely Used)', null, null), -- 290. was: Barely used
  ('76c7f9da-1e60-4968-9988-4b2e0432f676', 'arts', null, 'Customised Resin Bookmark and Pen Set', null, null), -- 291. was: Customised Stationery Set with Bookmark & Pen
  ('1311a782-88be-4930-9ca8-adc371adb31b', 'arts', null, 'Customised Resin Pens', null, null), -- 292. was: Customised Pens
  ('ea37981e-4a54-42fb-b158-1917e24967c1', 'arts', null, 'Customised Resin A7 Journal', null, null), -- 293. was: A7 Journal
  ('d0cf129b-019d-4e65-87ae-816491d2000b', 'arts', null, 'Custom Resin A7 Journal with Bookmark', null, null), -- 294. was: Custom Made A7 Journal
  ('87423b76-e291-4309-8391-702fd398a88d', 'arts', null, 'Custom Resin A5 Journal with Bookmark', null, null), -- 295. was: Custom Made A5 Journal
  ('f4a1905c-8880-4008-a923-33cc197af2f3', 'beauty', 'unisex', 'Arabian Perfume Set (2 Pieces)', null, null), -- 296. was: Get both
  ('85031c16-f373-410c-afdc-92740e943480', 'beauty', 'unisex', 'Arabian Perfume Set (2 Pieces)', null, null), -- 297. was: Resell
  ('d7cfb7e9-fef1-4f5b-bfaa-30c4b213be5a', 'fashion', 'women', 'Women''s ''66'' Jersey T-Shirts and Embellished Flat Slides', null, null), -- 298. was: On sales
  ('78cd2dae-d7ed-4723-8e67-ff8b360e4ccb', 'fashion', 'women', 'Women''s Logo Strap Flat Slides (Assorted Colours)', null, 'Women''s flat slides with a logo strap, in assorted colours.'), -- 299. was: Foreign Palm Oil
  ('526251fd-c10d-4a9e-ae75-bb8fea0d1f00', 'fashion', null, 'Foreign Luxury Slides (No Photos)', 'rejected', null), -- 300. was: Foreign luxury pam
  ('297378c5-5f82-4315-bd03-a16ff27fa88a', 'fashion', 'women', 'Women''s Applique T-Shirt and Wide-Leg Trousers Set (Pink, Blue, White)', null, null), -- 301. was: Item for sale
  ('ee92594b-30c1-43a9-ae07-888f0974d643', 'fashion', 'women', 'Women''s Red Loose Maxi Dress', null, null), -- 302. was: On sales
  ('e527ba60-f217-45f4-8805-f7de7c64369b', 'home', null, '2-Step Folding Ladder', null, null), -- 303. was: 2 steps
  ('fa75d7c2-54fe-432d-b98f-3df9b380d1b3', 'fashion', 'women', 'Women''s Printed Pleated Shirt and Trousers Set (Assorted Prints)', null, null), -- 304. was: Item for sale
  ('707a3df2-df97-4460-90ea-fa18ca5f9841', 'fashion', 'women', 'Women''s Lace-Up Strappy Heeled Sandals (Nude, Pink, White, Black)', null, null), -- 305. was: On sales
  ('e3baac0d-e06e-4803-a517-1dbf41085a52', 'fashion', 'women', 'Women''s Ruched Kaftan Maxi Dress with Leopard Trim (Lilac, White, Black, Mustard, Wine)', null, null), -- 306. was: On sales
  ('832f2232-85d1-4634-b619-3f6d2220dbe8', 'fashion', 'women', 'Women''s Ribbed Top and Maxi Skirt Set with Belt (Red, Black, Yellow, Blue, Pink)', null, null), -- 307. was: 2pcs
  ('b0c3d241-ed31-4b41-b9f4-60ffe8baf237', 'fashion', 'women', 'Women''s Belted Shirt and Wide-Leg Trousers Set (Red, Purple, Black, White, Blue)', null, null), -- 308. was: On sales
  ('ecde01b1-dddd-4864-8a60-b32cc7c472ef', 'home', null, '2-in-1 Faux Marble Nesting Centre Tables', null, null), -- 309. was: 2 in 1 faux marble top center table
  ('e567d635-ff0a-4795-bc7e-c5f39db69460', 'home', null, 'Ultrasonic Air Humidifier', null, null); -- 310. was: PRICE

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
