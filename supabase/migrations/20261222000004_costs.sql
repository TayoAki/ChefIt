-- What an item costs to make: packaging and working minutes, for the item or for each of its sizes.
-- Menus are public, so this sits in its own table that only the maker can read.
create table public.menu_costs (
  menu_id uuid primary key references public.menus (id) on delete cascade,
  chef_id uuid not null references public.chefs (id) on delete cascade,
  pack_cents int not null default 0 check (pack_cents >= 0),
  mins double precision not null default 0 check (mins >= 0),
  sizes jsonb not null default '[]'
);
create index on public.menu_costs (chef_id);
alter table public.menu_costs enable row level security;
revoke all on public.menu_costs from anon, authenticated;
grant select on public.menu_costs to authenticated;
create policy "that chef" on public.menu_costs for select to authenticated using (chef_id = (select public.my_chef()));

-- Power, gas and kitchen rent for an hour of work.
alter table public.chef_private add column run_cents int not null default 0 check (run_cents >= 0);
