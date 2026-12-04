-- Réglages et offres de départ (modifiables ensuite dans /admin)
INSERT INTO "shop"."settings" ("key", "value") VALUES
  ('depositPct', '30'),
  ('vatRate', '0'),
  ('previewDomain', '"apercu.alpentic.com"'),
  ('ordersOpen', 'true')
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "shop"."offers" ("slug", "name_fr", "name_en", "pitch_fr", "pitch_en", "includes_fr", "includes_en", "price_cents", "quote_only", "hosting_monthly_cents", "position") VALUES
  ('page-de-lancement', 'Page de lancement', 'Launch page',
   'Une page sur mesure, en ligne en 7 jours. Pour lancer une activité, un projet ou un événement.', 'One custom page, live in 7 days. To launch a business, a project or an event.',
   '{"Une page sur mesure","Formulaire de contact","Adaptée au mobile","En ligne en 7 jours"}',
   '{"One custom page","Contact form","Mobile-ready","Live in 7 days"}',
   49000, false, 2900, 1),
  ('site-vitrine', 'Site vitrine', 'Business website',
   'Le site complet d''une entreprise locale, facile à mettre à jour.', 'A complete website for a local business, easy to update yourself.',
   '{"Jusqu''à 5 pages","Référencement local et fiche Google","Version anglaise en option","Prise en main pour le modifier vous-même"}',
   '{"Up to 5 pages","Local SEO and Google Business profile","French version as an option","Training so you can edit it yourself"}',
   99000, false, 2900, 2),
  ('sur-mesure', 'Sur mesure', 'Custom build',
   'Quand le site doit travailler : réserver, vendre, gérer.', 'When the website has to work: bookings, sales, management.',
   '{"Réservation ou paiement en ligne","Boutique","Espace client","Connexion à vos outils"}',
   '{"Online booking or payment","Online shop","Customer area","Connected to your tools"}',
   250000, true, 2900, 3)
ON CONFLICT DO NOTHING;
