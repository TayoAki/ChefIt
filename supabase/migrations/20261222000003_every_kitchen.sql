-- Bakers, caterers, meal prep cooks, teachers and anyone who sells food to order, next to private chefs.
-- A visit (dinner, prep, event, class) takes the whole day. An order does not: a kitchen can fill several a day, up to its own limit.
alter table public.chefs drop constraint chefs_services_check;
alter table public.chefs
  add constraint chefs_services_check check (cardinality(services) > 0 and services <@ array['dinner', 'prep', 'event', 'class', 'order']),
  add column trade text not null default 'chef' check (trade in ('chef', 'baker', 'caterer', 'prep', 'maker', 'teacher')),
  add column event_from_cents int not null default 0 check (event_from_cents >= 0), add column event_min_cents int not null default 0 check (event_min_cents >= 0),
  add column class_from_cents int not null default 0 check (class_from_cents >= 0), add column class_min_cents int not null default 0 check (class_min_cents >= 0),
  add column order_min_cents int not null default 0 check (order_min_cents >= 0), add column delivery_cents int not null default 0 check (delivery_cents >= 0),
  add column pickup boolean not null default true, add column delivers boolean not null default false,
  add column lead_days int not null default 3 check (lead_days between 0 and 180),
  add column orders_a_day int not null default 5 check (orders_a_day between 1 and 200),
  add column open_days int[] not null default '{0,1,2,3,4,5,6}' check (open_days <@ array[0, 1, 2, 3, 4, 5, 6]),
  add column open_from time not null default '09:00', add column open_to time not null default '18:00',
  add column instant boolean not null default true,
  add column area text not null default 'atlF',
  -- Georgia asks a home kitchen that sells online to show its name, phone and address (or a state number instead) and a set notice.
  add column kitchen text not null default '' check (kitchen in ('', 'home', 'licensed')),
  add column home_id text not null default '', add column home_phone text not null default '';
-- Where to collect an order. A client sees it on their own booking once the order is booked.
alter table public.chef_private add column pickup_at text not null default '';

alter table public.menus drop constraint menus_service_check;
alter table public.menus
  add constraint menus_service_check check (service in ('dinner', 'prep', 'event', 'class', 'order')),
  add column unit text not null default '', add column sizes jsonb not null default '[]', add column flavors text[] not null default '{}',
  add column min_qty int not null default 1 check (min_qty between 1 and 500);

alter table public.bookings drop constraint bookings_service_check;
alter table public.bookings
  add constraint bookings_service_check check (service in ('dinner', 'prep', 'event', 'class', 'order')),
  add column items jsonb not null default '[]', add column how text not null default '' check (how in ('', 'pickup', 'delivery')),
  add constraint order_has_items check (service <> 'order' or (how <> '' and jsonb_array_length(items) > 0));

-- One row per order that holds a place on a day.
create table public.order_days (
  booking_id uuid primary key references public.bookings (id) on delete cascade,
  chef_id uuid not null references public.chefs (id) on delete cascade,
  date date not null
);
create index on public.order_days (chef_id, date);
alter table public.order_days enable row level security;
revoke all on public.order_days from anon, authenticated;
grant select (chef_id, date) on public.order_days to anon, authenticated;
create policy "everyone sees how full a day is" on public.order_days for select using (public.open_chef(chef_id) or chef_id = (select public.my_chef()));

-- The limit holds even when two people sign at the same moment: each one waits for the other here.
create function public.check_order_day() returns trigger language plpgsql set search_path = '' as $$
declare most int; begin
  select orders_a_day into most from public.chefs where id = new.chef_id for no key update;
  if (select count(*) from public.order_days where chef_id = new.chef_id and date = new.date and booking_id <> new.booking_id) >= most
  then raise exception 'That day is full' using errcode = 'check_violation', constraint = 'order_day_full'; end if;
  return new;
end $$;
create trigger full_day before insert or update on public.order_days for each row execute function public.check_order_day();

-- What the maker had checked when the price went out: the allergens and items a note or a tick was given for.
alter table public.booking_private add column if not exists sent_for jsonb;
