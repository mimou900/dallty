-- STEP 3. First real salons of Algiers, shown publicly with a Call button (no online booking).
-- First 8: details from the salon's own page or two sources. The other 12: one directory that says it
-- checked them (glammy.net), so call each one soon. 22 Dec 2026.
-- Run it after step 2, once the new version is online. Safe to run twice.
insert into public.businesses
  (slug, name, business_type, categories, area, city, address, phone, website_url, facebook_url,
   instagram_url, amenities, country, country_code, currency, timezone, marketplace_status, is_active, instant_booking)
select v.slug, v.name, v.cats[1], v.cats, v.area, 'Alger', v.address, v.phone, v.web, v.fb, v.ig, v.amen,
  'Algeria', 'DZ', 'DZD', 'Africa/Algiers', 'approved', true, false
from (values
  ('spa-by-yasmine', 'Spa by Yasmine', array['Spa','Massage','Skincare','Waxing'], 'Kouba', '240 Parc Ben Omar', '+213560176201', 'https://www.spabyyasmine.com/', null, null, array[]::text[]),
  ('hm-spa-sport', 'HM Spa & Sport', array['Spa','Massage','Wellness Center'], 'Chéraga', null, '+213540797499', 'https://hmspa-sport.com/', null, null, array[]::text[]),
  ('aremys-evasion-spa', 'Aremys Evasion Spa', array['Spa','Massage','Wellness Center'], 'Baba Hassen', 'Lot 80, coopérative Les Amendiers', '+213550060631', 'https://www.aremysevasion.com/', 'https://www.facebook.com/Aremysevasion/', null, array[]::text[]),
  ('epilia', 'Epilia', array['Laser Hair Removal','Skincare'], 'Saïd Hamdine', 'Saïd Hamdine, à côté de l''université', '+213560332222', 'https://epilialaser.com/', null, null, array[]::text[]),
  ('nailit-nail-bar', 'Nail''it Nail Bar', array['Nail Salon'], 'Hydra', '35 rue du Sahel', '+213540327150', null, 'https://www.facebook.com/nailitnailbar1/', null, array[]::text[]),
  ('barber-art-sidi-yahia', 'Barber Art Sidi Yahia', array['Barbershop'], 'Hydra', 'Chemin Sidi Yahia', '+213542371667', null, 'https://www.facebook.com/BarberArtDz/', null, array['men_only']),
  ('meches-en-l-hair', 'Mèches en l''hair', array['Hair Salon'], 'Hydra', 'Les Vergers, Val d''Hydra', '+213549893581', null, 'https://www.facebook.com/p/Meches-En-Lhair-100063725873111/', null, array[]::text[]),
  ('makeup-with-serine', 'Makeup with Serine', array['Makeup Studio','Hair Salon','Beauty Salon'], 'Chéraga', null, '+213552314558', null, null, 'https://www.instagram.com/makeupwithserine/', array[]::text[]),
  ('h-barber-hydra', 'H Barber', array['Barbershop'], 'Hydra', null, '+21320068346', null, null, null, array['men_only']::text[]),
  ('le-noble-artisan', 'Le Noble Artisan', array['Barbershop'], 'Dely Ibrahim', '315 coopérative El Moustakbel', '+213795147021', null, null, null, array['men_only']::text[]),
  ('nails-studio-ben-aknoun', 'Nails Studio Ben Aknoun', array['Nail Salon'], 'Ben Aknoun', null, '+213540367291', null, null, 'https://www.instagram.com/lms_nails_studio_7/', array[]::text[]),
  ('sed-studio', 'Sed Studio', array['Nail Salon','Eyebrows & Lashes'], 'Alger Centre', '41 rue Smaïl Haddouche, Telemly', '+213555900522', null, null, 'https://www.instagram.com/onglerie_sed/', array[]::text[]),
  ('zomoroda-lash-brow-bar', 'Zomoroda Lash & Brow Bar', array['Eyebrows & Lashes'], 'Baba Hassen', null, '+213553826615', null, null, 'https://www.instagram.com/__zomoroda__/', array[]::text[]),
  ('lly-brows', 'LLY Brows', array['Eyebrows & Lashes'], 'Ben Aknoun', 'Rue des Frères Aïssou', '+213792262234', null, null, 'https://www.instagram.com/lly_brow_07/', array[]::text[]),
  ('the-beauty-by-djazia-hydra', 'The Beauty by Djazia Hydra', array['Hair Salon','Makeup Studio','Skincare'], 'Hydra', 'Lot 4, cité Sellier, coopérative Mohamed Boudiaf', '+213554062173', null, null, 'https://www.instagram.com/thebeauty_bydjazia_sidiyahia/', array[]::text[]),
  ('stella-beauty', 'Stella Beauty', array['Beauty Salon','Hair Salon','Nail Salon','Waxing','Eyebrows & Lashes'], 'Ben Aknoun', 'À côté du cimetière de Ben Aknoun', '+213770669277', null, null, 'https://www.instagram.com/stella.beauty16/', array[]::text[]),
  ('un-temps-pour-soi', 'Un temps pour soi', array['Beauty Salon','Permanent Makeup','Hair Salon','Nail Salon','Makeup Studio','Eyebrows & Lashes'], 'Chéraga', 'Résidence Le Plateau, Dar Diaf', '+213552504129', null, null, 'https://www.instagram.com/un_temps_pour_soii/', array[]::text[]),
  ('soraya-esthetique', 'Soraya Esthétique', array['Skincare','Waxing','Massage'], 'Alger Centre', '8 rue Ampère', '+213558574645', null, null, 'https://www.instagram.com/soraya.esthetique16/', array[]::text[]),
  ('alba-beauty', 'Alba Beauty', array['Skincare','Laser Hair Removal'], 'Hydra', '27 rue de la Madeleine, Val d''Hydra', '+213779044310', null, null, 'https://www.instagram.com/albabeauty_esthetic/', array[]::text[]),
  ('maison-russe-elena', 'Maison Russe Elena', array['Permanent Makeup','Laser Hair Removal','Eyebrows & Lashes'], 'Chéraga', 'Route du Petit Staouéli', '+213657449598', null, null, 'https://www.instagram.com/maison_russe_elena/', array[]::text[])
) as v(slug, name, cats, area, address, phone, web, fb, ig, amen)
where not exists (select 1 from public.businesses b where b.slug = v.slug);

-- The salons' own photos, from their own websites. Only light, colour and crop were touched.
insert into public.business_gallery (business_id, url, category, sort_order)
select b.id, 'https://www.dallty.com/salons/' || b.slug || '-' || n || '.webp', 'interior', n - 1
from public.businesses b cross join generate_series(1, 6) n
where b.slug in ('aremys-evasion-spa', 'hm-spa-sport') and b.owner_id is null
  and not exists (select 1 from public.business_gallery g where g.business_id = b.id);
update public.businesses
set image_url = 'https://www.dallty.com/salons/' || slug || '-1.webp', cover_url = 'https://www.dallty.com/salons/' || slug || '-1.webp'
where slug in ('aremys-evasion-spa', 'hm-spa-sport') and owner_id is null and image_url is null;

select name, categories, area, phone, marketplace_status from public.businesses order by name;
