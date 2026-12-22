-- Ladle. Money is whole cents. Browsers may only read, and only what the policies below allow.
-- Every write goes through the server, which checks the rules first.
create extension if not exists btree_gist with schema extensions;

create table public.chefs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$'),
  domain text unique check (domain = lower(domain)),
  approved boolean not null default false,
  hidden boolean not null default false,
  name text not null check (char_length(name) between 1 and 80),
  tag text not null default '', bio text not null default '', areas text not null default '',
  cuisines text[] not null default '{}',
  services text[] not null check (cardinality(services) > 0 and services <@ array['dinner', 'prep']),
  color text not null default 'beet', photo text not null default '', art int not null default 1,
  from_cents int not null default 0 check (from_cents >= 0), min_cents int not null default 0 check (min_cents >= 0),
  prep_from_cents int not null default 0 check (prep_from_cents >= 0), prep_min_cents int not null default 0 check (prep_min_cents >= 0),
  travel_cents int not null default 0 check (travel_cents >= 0),
  rush_fee_cents int not null default 0 check (rush_fee_cents >= 0), rush_hours int not null default 48 check (rush_hours >= 0),
  deposit_pct int not null default 40 check (deposit_pct between 0 and 100),
  balance_days int not null default 2 check (balance_days between 0 and 60),
  cancel_days int not null default 7 check (cancel_days between 0 and 90),
  blocked date[] not null default '{}',
  created_at timestamptz not null default now()
);

create table public.chef_private (
  chef_id uuid primary key references public.chefs (id) on delete cascade,
  target_cents int not null default 0, mile_cents int not null default 70, mins jsonb not null default '{}',
  phone text not null default '', sms_ok boolean not null default false,
  stripe_account text unique, stripe_ready boolean not null default false
);

-- How to pay a chef by hand. Clients see it once they have a booking with that chef.
create table public.chef_pay (
  chef_id uuid primary key references public.chefs (id) on delete cascade,
  pay text not null default '', pay_link text not null default '', card boolean not null default false
);

create table public.menus (
  id uuid primary key default gen_random_uuid(),
  chef_id uuid not null references public.chefs (id) on delete cascade,
  name text not null, descr text not null default '', service text not null check (service in ('dinner', 'prep')),
  price_cents int not null check (price_cents > 0),
  recipe_ids uuid[] not null default '{}', dishes jsonb not null default '[]',
  img text not null default '', photo text not null default '', hidden boolean not null default false,
  deleted_at timestamptz, created_at timestamptz not null default now()
);
create index on public.menus (chef_id);

create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  chef_id uuid not null references public.chefs (id) on delete cascade,
  name text not null, course text not null, serves numeric not null check (serves > 0),
  allergens text[] not null default '{}', ing jsonb not null default '[]', steps text not null default '',
  deleted_at timestamptz, created_at timestamptz not null default now()
);
create index on public.recipes (chef_id);

create type public.booking_status as enum ('new', 'quoted', 'changes', 'approved', 'booked', 'done', 'cancelled', 'declined');

create table public.bookings (
  id uuid primary key,
  chef_id uuid not null references public.chefs (id),
  client_id uuid references auth.users (id) on delete set null,
  client_name text not null, client_email text not null default '', client_phone text not null default '',
  service text not null check (service in ('dinner', 'prep')),
  date date not null, time time not null, guests int not null check (guests between 1 and 500),
  meals int not null default 1 check (meals between 1 and 50), weeks int not null default 1 check (weeks between 1 and 52),
  occasion text not null default '', budget_cents int not null default 0,
  menu_id uuid references public.menus (id), menu jsonb, -- menu is the copy the client agreed to
  allergies text[] not null default '{}', other text not null default '', severe boolean not null default false,
  diet text not null default '', equip text[] not null default '{}',
  food text not null default 'chef', gear text not null default 'host', cook text not null default 'home',
  address text not null default '', area text not null, notes text not null default '',
  status public.booking_status not null default 'new',
  quote jsonb, trued_cents int, al_ok text not null default '', change text not null default '', pay_link text not null default '',
  cancelled_by text, cancelled_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.bookings (chef_id);
create index on public.bookings (client_id);

create table public.booking_private (
  booking_id uuid primary key references public.bookings (id) on delete cascade,
  chef_id uuid not null references public.chefs (id) on delete cascade,
  miles numeric, hours numeric, draft jsonb, labels jsonb not null default '{}', checks jsonb not null default '{}',
  ai_flags jsonb not null default '[]', ai_checked timestamptz, blind_ok boolean not null default false,
  visits date[] not null default '{}', rebooked boolean not null default false, archived boolean not null default false
);
create index on public.booking_private (chef_id);

-- One row per chef per taken day. The primary key is what stops two clients getting the same date.
create table public.chef_dates (
  chef_id uuid not null references public.chefs (id) on delete cascade,
  date date not null,
  booking_id uuid not null references public.bookings (id) on delete cascade,
  primary key (chef_id, date)
);
create index on public.chef_dates (booking_id);

-- What the client signed, word for word.
create table public.agreements (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete restrict,
  name text not null, signed_at timestamptz not null default now(), ip text not null default '',
  terms text[] not null, total_cents int not null, dep_cents int not null, quote jsonb not null, menu jsonb, booking jsonb not null,
  void boolean not null default false
);
create index on public.agreements (booking_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete restrict,
  chef_id uuid not null references public.chefs (id),
  kind text not null check (kind in ('deposit', 'balance', 'tip', 'refund')),
  cents int not null check (cents > 0), method text not null,
  status text not null check (status in ('open', 'pending', 'received', 'failed')),
  stripe_session text unique, stripe_intent text, stripe_account text, stripe_refund text unique,
  refund_of uuid references public.payments (id),
  created_at timestamptz not null default now(), settled_at timestamptz
);
create index on public.payments (booking_id);
-- One open payment page per booking and kind, so two quick taps cannot charge twice.
create unique index one_open_page on public.payments (booking_id, kind) where status = 'open';

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  chef_id uuid not null references public.chefs (id) on delete cascade,
  store text not null, cat text not null, total_cents int not null check (total_cents > 0), date date not null,
  parts jsonb not null default '[]', photo text not null default '',
  deleted_at timestamptz, created_at timestamptz not null default now()
);
create index on public.receipts (chef_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  by text not null check (by in ('client', 'chef')),
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default clock_timestamp(), seen_at timestamptz
);
create index on public.messages (booking_id, created_at);

create table public.reviews (
  booking_id uuid primary key references public.bookings (id) on delete cascade,
  chef_id uuid not null references public.chefs (id) on delete cascade,
  stars int not null check (stars between 1 and 5), body text not null default '', name text not null,
  created_at timestamptz not null default now()
);
create index on public.reviews (chef_id);

create table public.tax_rates (
  area text not null, from_date date not null, to_date date not null check (to_date >= from_date),
  rate numeric(6, 3) not null check (rate between 0 and 15), confirmed_at timestamptz not null default now(),
  primary key (area, from_date),
  exclude using gist (area with =, daterange(from_date, to_date, '[]') with &&)
);

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '', phone text not null default '', sms_ok boolean not null default false, sms_at timestamptz
);

-- Server only from here down: no policy means nobody but the server can read them.
create table public.outbox (
  id bigint generated always as identity primary key,
  dedupe text unique, channel text not null check (channel in ('email', 'sms')), recipient text not null,
  subject text not null default '', body text not null, link text not null default '',
  status text not null default 'waiting' check (status in ('waiting', 'sending', 'sent', 'failed', 'skipped')),
  tries int not null default 0, error text not null default '', next_at timestamptz not null default now(), created_at timestamptz not null default now(), sent_at timestamptz
);
create index on public.outbox (next_at) where status in ('waiting', 'sending');
create table public.stripe_events (id text primary key, at timestamptz not null default now());
create table public.usage (who uuid not null, what text not null, day date not null, count int not null default 0, primary key (who, what, day));

-- Bookings may only move along these steps, whatever the server code does.
create function public.check_step() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status and not (case old.status
    when 'new' then new.status in ('quoted', 'cancelled', 'declined')
    when 'quoted' then new.status in ('approved', 'changes', 'new', 'cancelled', 'declined')
    when 'changes' then new.status in ('quoted', 'new', 'cancelled', 'declined')
    when 'approved' then new.status in ('booked', 'quoted', 'cancelled', 'declined')
    when 'booked' then new.status in ('done', 'quoted', 'cancelled', 'declined')
    else false end)
  then raise exception 'A booking cannot go from % to %', old.status, new.status using errcode = 'check_violation'; end if;
  return new;
end $$;
create trigger step before update on public.bookings for each row execute function public.check_step();

-- A signed copy never changes. It can only be marked void when a new quote replaces it.
create function public.keep_signed() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'Signed agreements are kept' using errcode = 'check_violation'; end if;
  if (to_jsonb(new) - 'void') is distinct from (to_jsonb(old) - 'void') or (old.void and not new.void)
  then raise exception 'Signed agreements cannot be changed' using errcode = 'check_violation'; end if;
  return new;
end $$;
create trigger keep_signed before update or delete on public.agreements for each row execute function public.keep_signed();

-- Who is asking. Security definer so a policy on one table can look at another without looping.
create function public.my_chef() returns uuid language sql stable security definer set search_path = '' as
$$ select id from public.chefs where user_id = (select auth.uid()) $$;
create function public.my_booking(b uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.bookings x where x.id = b and (x.client_id = (select auth.uid()) or x.chef_id = public.my_chef())) $$;
create function public.my_client_chef(c uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.bookings x where x.chef_id = c and x.client_id = (select auth.uid())) $$;
create function public.open_chef(c uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.chefs x where x.id = c and x.approved) $$;

do $$ declare t text; begin
  foreach t in array array['chefs','chef_private','chef_pay','menus','recipes','bookings','booking_private','chef_dates','agreements','payments','receipts','messages','reviews','tax_rates','profiles','outbox','stripe_events','usage'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
alter default privileges in schema public revoke all on tables from anon, authenticated;

grant select on public.chefs, public.menus, public.reviews, public.tax_rates to anon, authenticated;
grant select (chef_id, date) on public.chef_dates to anon, authenticated;
grant select on public.chef_private, public.chef_pay, public.recipes, public.bookings, public.booking_private, public.payments, public.receipts, public.messages, public.profiles to authenticated;
-- The IP address on a signature stays on the server.
grant select (id, booking_id, name, signed_at, terms, total_cents, dep_cents, quote, menu, void) on public.agreements to authenticated;
revoke execute on function public.my_chef(), public.my_booking(uuid), public.my_client_chef(uuid), public.open_chef(uuid) from public;
grant execute on function public.my_chef(), public.my_booking(uuid), public.my_client_chef(uuid), public.open_chef(uuid) to anon, authenticated, service_role;

create policy "open chefs, your own, and chefs you booked" on public.chefs for select using (approved or user_id = (select auth.uid()) or public.my_client_chef(id));
create policy "that chef" on public.chef_private for select to authenticated using (chef_id = (select public.my_chef()));
create policy "that chef and their clients" on public.chef_pay for select to authenticated using (chef_id = (select public.my_chef()) or public.my_client_chef(chef_id));
create policy "menus of open chefs" on public.menus for select using (chef_id = (select public.my_chef()) or (deleted_at is null and not hidden and public.open_chef(chef_id)));
create policy "that chef" on public.recipes for select to authenticated using (chef_id = (select public.my_chef()));
create policy "that chef and that client" on public.bookings for select to authenticated using (client_id = (select auth.uid()) or chef_id = (select public.my_chef()));
create policy "that chef" on public.booking_private for select to authenticated using (chef_id = (select public.my_chef()));
create policy "everyone sees which days are taken" on public.chef_dates for select using (public.open_chef(chef_id) or chef_id = (select public.my_chef()));
create policy "that chef and that client" on public.agreements for select to authenticated using (public.my_booking(booking_id));
create policy "that chef and that client" on public.payments for select to authenticated using (public.my_booking(booking_id));
create policy "that chef" on public.receipts for select to authenticated using (chef_id = (select public.my_chef()));
create policy "that chef and that client" on public.messages for select to authenticated using (public.my_booking(booking_id));
create policy "everyone" on public.reviews for select using (true);
create policy "everyone" on public.tax_rates for select using (true);
create policy "yourself" on public.profiles for select to authenticated using (user_id = (select auth.uid()));

-- Menu and cover photos are public. Receipt photos are private and only the server can fetch them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('photos', 'photos', true, 6291456, array['image/jpeg']), ('receipts', 'receipts', false, 6291456, array['image/jpeg'])
on conflict (id) do nothing;

-- Georgia Department of Revenue general rate charts: Oct 1 to Dec 31 2026, then Jan 1 to Mar 31 2027.
insert into public.tax_rates (area, from_date, to_date, rate)
select a, f::date, t::date, r from (values
  ('atlF', 8.9, 8.9), ('atlD', 8.9, 8.9), ('ful', 7.75, 7.75), ('dek', 8, 8), ('tri', 8.75, 8.75), ('cobb', 6, 6), ('gwi', 6, 6),
  ('cla', 8, 8), ('che', 7, 7), ('forsyth', 7, 7), ('hen', 8, 8), ('dou', 7, 7), ('fay', 7, 7), ('roc', 7, 8)) v (a, q4, q1)
cross join lateral (values ('2026-10-01', '2026-12-31', q4), ('2027-01-01', '2027-03-31', q1)) p (f, t, r);

-- Everyone signs in with an emailed code. Blank any password, so nobody can set one on an address before its owner arrives.
create function public.no_passwords() returns trigger language plpgsql security definer set search_path = '' as $$
begin new.encrypted_password := ''; return new; end $$;
revoke execute on function public.no_passwords() from public, anon, authenticated;
create trigger no_passwords before insert or update of encrypted_password on auth.users for each row execute function public.no_passwords();
