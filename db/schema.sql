create table if not exists shops (
  id text primary key,
  slug text not null unique,
  name text not null,
  password_hash text not null,
  timezone text not null default 'Asia/Riyadh',
  day_start_hour integer not null default 5 check (day_start_hour between 0 and 23),
  stamp_goal integer not null default 10 check (stamp_goal between 1 and 100),
  late_minutes integer not null default 15 check (late_minutes between 1 and 600),
  failed_logins integer not null default 0,
  locked_until integer not null default 0
);
create table if not exists counters (
  shop_id text not null references shops(id) on delete cascade,
  business_day text not null,
  last_number integer not null,
  primary key (shop_id, business_day)
);
create table if not exists cards (
  id text primary key,
  shop_id text not null references shops(id) on delete cascade,
  device_id text not null,
  token text not null unique,
  stamps integer not null default 0 check (stamps >= 0),
  google_saved integer not null default 0,
  unique (shop_id, device_id)
);
create table if not exists orders (
  id text primary key,
  shop_id text not null references shops(id) on delete cascade,
  business_day text not null,
  number integer not null,
  token text not null unique,
  card_id text references cards(id) on delete set null,
  status text not null default 'preparing'
    check (status in ('preparing', 'ready', 'picked_up', 'cancelled', 'expired')),
  remind_count integer not null default 0,
  created_at integer not null,
  ready_at integer,
  unique (shop_id, business_day, number)
);
create index if not exists orders_open_idx on orders (shop_id, status);
create index if not exists orders_card_idx on orders (card_id, created_at);
create table if not exists push_subs (
  endpoint text primary key,
  card_id text not null references cards(id) on delete cascade,
  p256dh text not null,
  auth text not null
);
create index if not exists push_subs_card_idx on push_subs (card_id);
