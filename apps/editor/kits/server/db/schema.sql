-- Tables de l'application. Peut être relancé : rien n'est effacé.
create table if not exists articles (
  id text primary key,
  title text not null,
  detail text,
  -- Le prix comme il est écrit, puis son montant en centimes. Vide : ne se vend pas.
  price text,
  price_cents integer check (price_cents >= 0),
  currency text check (currency ~ '^[A-Z]{3}$'),
  image_url text,
  position integer not null default 0,
  available boolean not null default true,
  created_at timestamptz not null default now(),
  check ((price_cents is null) = (currency is null))
);
create unique index if not exists articles_title on articles (lower(title));

create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  request_key text not null unique,
  -- « pending » : reçue, pas encore payée. Le paiement reste à brancher.
  status text not null default 'pending' check (status in ('pending', 'paid', 'shipped', 'cancelled')),
  total_cents integer not null check (total_cents >= 0),
  currency text not null,
  created_at timestamptz not null default now()
);

-- Le titre et le prix du jour de la commande y restent, même si l'article change.
create table if not exists order_lines (
  id bigint generated always as identity primary key,
  order_id uuid not null references orders (id) on delete cascade,
  article_id text references articles (id) on delete set null,
  title text not null,
  option text,
  quantity integer not null check (quantity between 1 and 99),
  price_cents integer not null check (price_cents >= 0)
);
create index if not exists order_lines_order on order_lines (order_id);

-- Seul le serveur lit ces tables. Sans cette protection, un hébergeur qui ouvre
-- une API sur la base (Supabase) les montrerait à tout le monde.
alter table articles enable row level security;
alter table orders enable row level security;
alter table order_lines enable row level security;
