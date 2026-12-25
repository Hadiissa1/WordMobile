-- Les articles du design. Peut être relancé : ce que vous avez changé dans la base reste.
insert into articles (id, title, detail, price, price_cents, currency, image_url, position) values
  ('bowl-poulet-signature', 'Bowl poulet signature', null, '14,90 €', 1490, 'EUR', null, 0),
  ('pizza-margherita', 'Pizza Margherita', null, '12,50 €', 1250, 'EUR', null, 1),
  ('ramen-poulet-miso', 'Ramen poulet miso', null, '13,90 €', 1390, 'EUR', null, 2)
on conflict do nothing;
-- Ce que le total dessiné compte en plus des articles.
insert into fees (id, amount_cents) values ('frais', 199) on conflict do nothing;
