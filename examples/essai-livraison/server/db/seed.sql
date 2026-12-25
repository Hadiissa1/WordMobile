-- Les articles du design. Peut être relancé : ce que vous avez changé dans la base reste.
insert into articles (id, title, detail, price, price_cents, currency, image_url, position) values
  ('bowl-poulet-signature', 'Bowl poulet signature', null, '14,90 €', 1490, 'EUR', null, 0)
on conflict do nothing;
-- Ce que le total dessiné compte en plus des articles.
insert into fees (id, amount_cents) values ('frais', 199) on conflict do nothing;
