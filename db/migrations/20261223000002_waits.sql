-- Minutes an item bakes, cools or sets with nobody working on it. The day plan leaves this gap before packing.
alter table public.menu_costs add column wait_mins double precision not null default 0 check (wait_mins >= 0);
