-- =============================================================================
-- RONA BYTYQI — 0006 Reference data required in every environment.
-- Nothing here invents prices, tax rates, delivery times or legal details:
--  * payment methods are created DISABLED,
--  * shipping zones are created WITHOUT shipping methods/prices,
--  * tax rules are created INACTIVE with empty rates, flagged for review,
--  * legal pages are UNPUBLISHED drafts with [bracketed] fields to complete.
-- =============================================================================

insert into public.store_settings(key, value) values
  ('store', jsonb_build_object(
     'name', 'RONA BYTYQI',
     'tagline', jsonb_build_object('en', 'Elegance Without Boundaries', 'sq', 'Elegancë pa kufij'),
     'support_email', '', 'phone', '', 'whatsapp', '', 'instagram', '',
     'timezone', 'Europe/Belgrade', 'origin_country', 'XK')),
  ('legal', jsonb_build_object(
     'company_name', '', 'registration_number', '', 'fiscal_number', '', 'vat_number', '',
     'address_line1', '', 'address_line2', '', 'city', '', 'postal_code', '', 'country', 'XK',
     'bank_details', '', 'eori_number', '')),
  ('currencies', jsonb_build_object(
     'base', 'EUR', 'display', jsonb_build_array('EUR', 'USD', 'GBP', 'CHF'),
     'auto_convert', true, 'rounding', 'none')),
  ('fulfilment', jsonb_build_object('dispatch_days_min', null, 'dispatch_days_max', null)),
  ('production', jsonb_build_object(
     'weekly_capacity_units', null, 'booking_horizon_weeks', 26, 'working_weekdays', jsonb_build_array(1, 2, 3, 4, 5))),
  ('inventory', jsonb_build_object('low_stock_threshold', 1)),
  ('checkout', jsonb_build_object(
     'guest_checkout', true, 'collect_abandoned_carts', true, 'terms_required', true,
     'default_country', 'DE')),
  ('returns', jsonb_build_object('window_days', null, 'made_to_order_returnable', null)),
  ('analytics', jsonb_build_object('ga4_measurement_id', '', 'meta_pixel_id', '', 'search_console_verification', '')),
  ('social', jsonb_build_object('instagram_handle', '', 'instagram_embed_posts', jsonb_build_array()))
on conflict (key) do nothing;

insert into public.inventory_locations(code, name, country, is_default)
values ('KS-STUDIO', 'Kosovo studio', 'XK', true)
on conflict (code) do nothing;

insert into public.categories(slug, name, description, sort_order, show_in_nav) values
  ('evening-dresses', '{"en": "Evening Dresses", "sq": "Fustane mbrëmjeje"}', '{}', 1, true),
  ('luxury-gowns', '{"en": "Luxury Gowns", "sq": "Fustane luksoze"}', '{}', 2, true),
  ('cocktail-dresses', '{"en": "Cocktail Dresses", "sq": "Fustane koktej"}', '{}', 3, true)
on conflict (slug) do nothing;

-- Payment methods — ALL DISABLED until the commercial agreement, credentials and
-- receiving details are in place and the integration has been tested.
insert into public.payment_methods(code, kind, adapter, display_name, description, charge_currency, reservation_minutes, sort_order) values
  ('card', 'card', 'bank_hpp',
    '{"en": "Visa / Mastercard", "sq": "Visa / Mastercard"}',
    '{"en": "Secure card payment with 3D Secure, processed by our bank.", "sq": "Pagesë e sigurt me kartelë me 3D Secure, e procesuar nga banka jonë."}',
    'EUR', 30, 1),
  ('western_union', 'manual_transfer', 'manual_transfer',
    '{"en": "Western Union", "sq": "Western Union"}',
    '{"en": "Pay by Western Union transfer. Your order is confirmed once we have verified the received funds.", "sq": "Paguani me transfertë Western Union. Porosia konfirmohet pasi të verifikojmë fondet e pranuara."}',
    'EUR', 4320, 2),
  ('moneygram', 'manual_transfer', 'manual_transfer',
    '{"en": "MoneyGram", "sq": "MoneyGram"}',
    '{"en": "Pay by MoneyGram transfer. Your order is confirmed once we have verified the received funds.", "sq": "Paguani me transfertë MoneyGram. Porosia konfirmohet pasi të verifikojmë fondet e pranuara."}',
    'EUR', 4320, 3),
  ('ria', 'manual_transfer', 'manual_transfer',
    '{"en": "Ria Money Transfer", "sq": "Ria Money Transfer"}',
    '{"en": "Pay by Ria transfer. Your order is confirmed once we have verified the received funds.", "sq": "Paguani me transfertë Ria. Porosia konfirmohet pasi të verifikojmë fondet e pranuara."}',
    'EUR', 4320, 4)
on conflict (code) do nothing;

-- Shipping zones (countries only — no prices or delivery times are assumed).
insert into public.shipping_zones(code, name, countries, is_rest_of_world, default_incoterm, sort_order) values
  ('XK', 'Kosovo', '{XK}', false, 'DAP', 1),
  ('AL', 'Albania', '{AL}', false, 'DAP', 2),
  ('EU', 'European Union', '{AT,BE,BG,HR,CY,CZ,DK,EE,FI,FR,DE,GR,HU,IE,IT,LV,LT,LU,MT,NL,PL,PT,RO,SK,SI,ES,SE}', false, 'DAP', 3),
  ('CH', 'Switzerland', '{CH,LI}', false, 'DAP', 4),
  ('GB', 'United Kingdom', '{GB}', false, 'DAP', 5),
  ('US', 'United States', '{US}', false, 'DAP', 6),
  ('CA', 'Canada', '{CA}', false, 'DAP', 7),
  ('ROW', 'Rest of world', '{}', true, 'DAP', 99)
on conflict (code) do nothing;

-- Tax / customs rule skeletons: INACTIVE, no rates. Activate only after
-- professional review (Admin > Settings > Tax & customs).
insert into public.tax_rules(code, name, scope, countries, is_fallback, incoterm, customer_notice, sort_order) values
  ('XK_DOMESTIC', 'Kosovo — domestic sale', 'domestic', '{XK}', false, 'DAP',
    '{"en": "", "sq": ""}', 1),
  ('EU_IMPORT', 'European Union — import', 'export', '{AT,BE,BG,HR,CY,CZ,DK,EE,FI,FR,DE,GR,HU,IE,IT,LV,LT,LU,MT,NL,PL,PT,RO,SK,SI,ES,SE}', false, 'DAP',
    '{"en": "Import VAT, duties and carrier handling fees may be charged by the carrier on delivery.", "sq": "TVSH-ja e importit, doganat dhe tarifat e transportuesit mund të paguhen te dorëzimi."}', 2),
  ('GB_IMPORT', 'United Kingdom — import', 'export', '{GB}', false, 'DAP',
    '{"en": "Import VAT, duties and carrier handling fees may be charged by the carrier on delivery.", "sq": "TVSH-ja e importit, doganat dhe tarifat e transportuesit mund të paguhen te dorëzimi."}', 3),
  ('CH_IMPORT', 'Switzerland — import', 'export', '{CH,LI}', false, 'DAP',
    '{"en": "Import VAT, duties and carrier handling fees may be charged by the carrier on delivery.", "sq": "TVSH-ja e importit, doganat dhe tarifat e transportuesit mund të paguhen te dorëzimi."}', 4),
  ('US_IMPORT', 'United States — import', 'export', '{US}', false, 'DAP',
    '{"en": "Import duties and carrier fees may be charged on delivery.", "sq": "Doganat dhe tarifat e transportuesit mund të paguhen te dorëzimi."}', 5),
  ('AL_IMPORT', 'Albania — import', 'export', '{AL}', false, 'DAP',
    '{"en": "Import VAT, duties and carrier fees may be charged on delivery.", "sq": "TVSH-ja e importit, doganat dhe tarifat e transportuesit mund të paguhen te dorëzimi."}', 6),
  ('ROW_IMPORT', 'Rest of world — import', 'export', '{}', true, 'DAP',
    '{"en": "Import taxes, duties and carrier fees may be charged on delivery.", "sq": "Taksat e importit, doganat dhe tarifat e transportuesit mund të paguhen te dorëzimi."}', 99)
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- Editable e-mail templates (markdown + {{variables}}). English and Albanian.
-- ---------------------------------------------------------------------------
insert into public.email_templates(key, name, subject, body, variables) values
('order_confirmation', 'Order confirmation',
 '{"en": "Your RONA BYTYQI order {{order_number}}", "sq": "Porosia juaj RONA BYTYQI {{order_number}}"}',
 '{"en": "Dear {{customer_name}},\n\nThank you for your order **{{order_number}}**.\n\n{{items}}\n\n**Total: {{total}}**\n\n{{payment_instructions}}\n\n{{dispatch_estimate}}\n\nYou can follow your order at any time: {{order_link}}\n\nWith love,\nRONA BYTYQI",
   "sq": "E nderuar {{customer_name}},\n\nJu faleminderit për porosinë **{{order_number}}**.\n\n{{items}}\n\n**Totali: {{total}}**\n\n{{payment_instructions}}\n\n{{dispatch_estimate}}\n\nMund ta ndiqni porosinë tuaj në çdo kohë: {{order_link}}\n\nMe dashuri,\nRONA BYTYQI"}',
 '{customer_name,order_number,items,total,payment_instructions,dispatch_estimate,order_link}'),
('payment_confirmed', 'Payment confirmed',
 '{"en": "Payment received — order {{order_number}}", "sq": "Pagesa u pranua — porosia {{order_number}}"}',
 '{"en": "Dear {{customer_name}},\n\nWe have received your payment of **{{total}}** for order **{{order_number}}**.\n\n{{dispatch_estimate}}\n\nFollow your order: {{order_link}}\n\nRONA BYTYQI",
   "sq": "E nderuar {{customer_name}},\n\nE kemi pranuar pagesën tuaj prej **{{total}}** për porosinë **{{order_number}}**.\n\n{{dispatch_estimate}}\n\nNdiqni porosinë: {{order_link}}\n\nRONA BYTYQI"}',
 '{customer_name,order_number,total,dispatch_estimate,order_link}'),
('production_started', 'Production started',
 '{"en": "Your dress is now being made — {{order_number}}", "sq": "Fustani juaj po punohet — {{order_number}}"}',
 '{"en": "Dear {{customer_name}},\n\nOur atelier has started creating your made-to-order piece for order **{{order_number}}**.\n\n{{dispatch_estimate}}\n\nRONA BYTYQI",
   "sq": "E nderuar {{customer_name}},\n\nAtelieja jonë ka filluar punimin e fustanit tuaj sipas porosisë **{{order_number}}**.\n\n{{dispatch_estimate}}\n\nRONA BYTYQI"}',
 '{customer_name,order_number,dispatch_estimate,order_link}'),
('order_shipped', 'Order dispatched',
 '{"en": "Your order {{order_number}} is on its way", "sq": "Porosia juaj {{order_number}} është nisur"}',
 '{"en": "Dear {{customer_name}},\n\nYour order **{{order_number}}** has been dispatched from Kosovo with {{carrier}}.\n\nTracking number: **{{tracking_number}}**\nTrack your parcel: {{tracking_url}}\n\n{{customs_notice}}\n\nRONA BYTYQI",
   "sq": "E nderuar {{customer_name}},\n\nPorosia juaj **{{order_number}}** u nis nga Kosova me {{carrier}}.\n\nNumri i gjurmimit: **{{tracking_number}}**\nGjurmoni pakon: {{tracking_url}}\n\n{{customs_notice}}\n\nRONA BYTYQI"}',
 '{customer_name,order_number,carrier,tracking_number,tracking_url,customs_notice,order_link}'),
('order_delivered', 'Order delivered',
 '{"en": "Delivered — order {{order_number}}", "sq": "U dorëzua — porosia {{order_number}}"}',
 '{"en": "Dear {{customer_name}},\n\nYour order **{{order_number}}** has been delivered. We hope you love it.\n\nWe would be grateful for your review: {{review_link}}\n\nRONA BYTYQI",
   "sq": "E nderuar {{customer_name}},\n\nPorosia juaj **{{order_number}}** u dorëzua. Shpresojmë t''ju pëlqejë.\n\nDo t''ju ishim mirënjohës për një vlerësim: {{review_link}}\n\nRONA BYTYQI"}',
 '{customer_name,order_number,review_link,order_link}'),
('order_cancelled', 'Order cancelled',
 '{"en": "Order {{order_number}} cancelled", "sq": "Porosia {{order_number}} u anulua"}',
 '{"en": "Dear {{customer_name}},\n\nYour order **{{order_number}}** has been cancelled. {{reason}}\n\nIf you believe this is a mistake, please contact us.\n\nRONA BYTYQI",
   "sq": "E nderuar {{customer_name}},\n\nPorosia juaj **{{order_number}}** u anulua. {{reason}}\n\nNëse mendoni se është gabim, ju lutemi na kontaktoni.\n\nRONA BYTYQI"}',
 '{customer_name,order_number,reason,order_link}'),
('refund_issued', 'Refund issued',
 '{"en": "Refund for order {{order_number}}", "sq": "Rimbursim për porosinë {{order_number}}"}',
 '{"en": "Dear {{customer_name}},\n\nWe have issued a refund of **{{refund_amount}}** for order **{{order_number}}**. Depending on your bank or transfer provider it may take several business days to appear.\n\nRONA BYTYQI",
   "sq": "E nderuar {{customer_name}},\n\nKemi kthyer **{{refund_amount}}** për porosinë **{{order_number}}**. Varësisht nga banka ose shërbimi i transfertës, mund të duhen disa ditë pune që të shfaqet.\n\nRONA BYTYQI"}',
 '{customer_name,order_number,refund_amount,order_link}'),
('return_update', 'Return update',
 '{"en": "Your return {{return_number}}: {{return_status}}", "sq": "Kthimi juaj {{return_number}}: {{return_status}}"}',
 '{"en": "Dear {{customer_name}},\n\nYour return request **{{return_number}}** for order {{order_number}} is now: **{{return_status}}**.\n\n{{instructions}}\n\nRONA BYTYQI",
   "sq": "E nderuar {{customer_name}},\n\nKërkesa juaj për kthim **{{return_number}}** për porosinë {{order_number}} tani është: **{{return_status}}**.\n\n{{instructions}}\n\nRONA BYTYQI"}',
 '{customer_name,return_number,order_number,return_status,instructions}'),
('abandoned_cart', 'Abandoned cart reminder',
 '{"en": "Your selection is waiting for you", "sq": "Përzgjedhja juaj ju pret"}',
 '{"en": "Hello,\n\nYou left some beautiful pieces in your bag.\n\n{{items}}\n\nComplete your order: {{recovery_link}}\n\nRONA BYTYQI\n\n_You received this because you started a checkout. [Unsubscribe]({{unsubscribe_link}})_",
   "sq": "Përshëndetje,\n\nKeni lënë disa copa të bukura në shportë.\n\n{{items}}\n\nPërfundoni porosinë: {{recovery_link}}\n\nRONA BYTYQI\n\n_E morët këtë sepse filluat një blerje. [Çregjistrohu]({{unsubscribe_link}})_"}',
 '{items,recovery_link,unsubscribe_link}'),
('newsletter_confirm', 'Newsletter confirmation',
 '{"en": "Confirm your subscription", "sq": "Konfirmoni abonimin"}',
 '{"en": "Please confirm that you would like to receive news and offers from RONA BYTYQI:\n\n{{confirm_link}}\n\nIf you did not sign up, ignore this e-mail.",
   "sq": "Ju lutemi konfirmoni që dëshironi të merrni lajme dhe oferta nga RONA BYTYQI:\n\n{{confirm_link}}\n\nNëse nuk jeni regjistruar, injoroni këtë e-mail."}',
 '{confirm_link}'),
('admin_new_order', 'Staff: new order',
 '{"en": "New order {{order_number}} ({{total}})", "sq": "Porosi e re {{order_number}} ({{total}})"}',
 '{"en": "New order **{{order_number}}** from {{customer_name}} ({{country}}).\n\nPayment method: {{payment_method}}\nTotal: {{total}}\n\n{{admin_link}}",
   "sq": "Porosi e re **{{order_number}}** nga {{customer_name}} ({{country}}).\n\nMënyra e pagesës: {{payment_method}}\nTotali: {{total}}\n\n{{admin_link}}"}',
 '{order_number,customer_name,country,payment_method,total,admin_link}')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Information & legal pages — unpublished drafts. Every [bracketed] field must
-- be completed and the text reviewed by a legal professional before publishing.
-- ---------------------------------------------------------------------------
insert into public.pages(slug, title, body) values
('privacy-policy', '{"en": "Privacy Policy", "sq": "Politika e privatësisë"}',
 '{"en": "# Privacy Policy\n\n_Draft — to be completed and reviewed by a legal professional before publication._\n\n## Who we are\n[Company legal name], registered in Kosovo under number [registration number], [registered address]. Contact: [privacy e-mail].\n\n## What we collect\nName, e-mail, phone, delivery address, order and payment status information. Card details are entered on our bank''s secure payment page and are never stored by us.\n\n## Why we use it\nTo fulfil your order (contract), to comply with tax and customs obligations (legal obligation), and — only with your consent — to send marketing e-mails and to use analytics and advertising cookies.\n\n## Who we share it with\nOur payment providers, couriers (including customs authorities for international shipments), our e-mail provider and our hosting providers.\n\n## International transfers\n[Describe transfers and safeguards.]\n\n## How long we keep it\n[Retention periods, including statutory accounting periods.]\n\n## Your rights\nAccess, rectification, erasure, restriction, portability, objection and withdrawal of consent. Contact [privacy e-mail]. You may also lodge a complaint with your data-protection authority.\n",
   "sq": "# Politika e privatësisë\n\n_Draft — duhet plotësuar dhe rishikuar nga një profesionist ligjor para publikimit._\n\n[Plotësoni tekstin në shqip.]\n"}'),
('terms-and-conditions', '{"en": "Terms and Conditions", "sq": "Kushtet e përdorimit"}',
 '{"en": "# Terms and Conditions\n\n_Draft — to be completed and reviewed by a legal professional before publication._\n\n## Seller\n[Company legal name], [registered address], Kosovo. Registration no. [number].\n\n## Orders and contract\n[When the contract is concluded.]\n\n## Prices and payment\nPrices are shown in EUR; other currencies are shown for information. The currency actually charged is stated at checkout. [Payment terms.]\n\n## Made-to-order pieces\n[Production times, custom measurements, cancellation rules per applicable consumer law.]\n\n## Delivery, duties and taxes\n[Incoterms used per destination: DAP/DDP.]\n\n## Withdrawal, returns and warranty\nSee our Returns and Refunds policy.\n\n## Governing law\n[To be determined with legal advice.]\n",
   "sq": "# Kushtet e përdorimit\n\n_Draft — duhet plotësuar dhe rishikuar nga një profesionist ligjor para publikimit._\n\n[Plotësoni tekstin në shqip.]\n"}'),
('shipping-policy', '{"en": "Shipping Policy", "sq": "Politika e dërgesës"}',
 '{"en": "# Shipping Policy\n\n_Draft — complete before publication._\n\nAll orders are dispatched from our studio in Kosovo.\n\n## Dispatch times\nReady-to-ship pieces: [dispatch time]. Made-to-order pieces: the production time shown on each product page.\n\n## Delivery times and prices\n[Per destination and service — must match Admin > Shipping.]\n\n## Customs, duties and taxes\nFor shipments outside Kosovo, import VAT, customs duties and carrier fees may apply. [State whether DAP or DDP applies per destination.]\n\n## Tracking\nYou will receive a tracking number by e-mail when your order is dispatched.\n",
   "sq": "# Politika e dërgesës\n\n_Draft — plotësoni para publikimit._\n\n[Plotësoni tekstin në shqip.]\n"}'),
('returns-and-refunds', '{"en": "Returns and Refunds", "sq": "Kthimet dhe rimbursimet"}',
 '{"en": "# Returns and Refunds\n\n_Draft — to be completed and reviewed by a legal professional before publication. Consumer cancellation rights differ by country; do not assume all made-to-order items are exempt._\n\n## Ready-to-ship pieces\n[Return window, condition requirements, who pays return shipping.]\n\n## Made-to-order pieces\n[Distinguish standard-size made-to-order pieces from pieces personalised to the customer''s measurements, according to applicable law.]\n\n## How to request a return\nUse the returns form in your account or on the order page.\n\n## Refunds\n[Timeline and method — refunds are issued to the original payment method where possible.]\n",
   "sq": "# Kthimet dhe rimbursimet\n\n_Draft — duhet plotësuar dhe rishikuar nga një profesionist ligjor para publikimit._\n\n[Plotësoni tekstin në shqip.]\n"}'),
('cookie-policy', '{"en": "Cookie Policy", "sq": "Politika e cookies"}',
 '{"en": "# Cookie Policy\n\n_Draft — review before publication._\n\n## Strictly necessary\nShopping bag, language, currency, sign-in session and your cookie choices.\n\n## Analytics (with consent)\nGoogle Analytics 4.\n\n## Marketing (with consent)\nMeta Pixel.\n\nYou can change your choice at any time using the Cookie settings link in the footer.\n",
   "sq": "# Politika e cookies\n\n_Draft — rishikoni para publikimit._\n\n[Plotësoni tekstin në shqip.]\n"}'),
('about', '{"en": "About RONA BYTYQI", "sq": "Rreth RONA BYTYQI"}',
 '{"en": "# About\n\n[Brand story — written by the owner.]\n", "sq": "# Rreth nesh\n\n[Historia e markës — e shkruar nga pronarja.]\n"}')
on conflict (slug) do nothing;

-- Homepage content blocks (texts editable in Admin > Website Content).
insert into public.content_blocks(key, value) values
('home.hero', jsonb_build_object(
   'eyebrow', jsonb_build_object('en', 'RONA BYTYQI', 'sq', 'RONA BYTYQI'),
   'headline', jsonb_build_object('en', 'Elegance Without Boundaries.', 'sq', 'Elegancë pa kufij.'),
   'subheadline', jsonb_build_object('en', 'Evening dresses and gowns, crafted in Kosovo and delivered worldwide.', 'sq', 'Fustane mbrëmjeje dhe fustane luksoze, të punuara në Kosovë dhe të dërguara në mbarë botën.'),
   'cta_label', jsonb_build_object('en', 'Shop Now', 'sq', 'Bli tani'),
   'cta_href', '/shop',
   'image_path', null, 'mobile_image_path', null)),
('home.sections', jsonb_build_object(
   'new_arrivals', true, 'best_sellers', true, 'collections', true,
   'category_blocks', jsonb_build_array('evening-dresses', 'luxury-gowns', 'cocktail-dresses'),
   'special_offers', true, 'instagram', true, 'reviews', true, 'newsletter', true)),
('home.featured_product_ids', '[]'::jsonb)
on conflict (key) do nothing;
