-- Dinners, meal prep, catering and classes: what a whole visit costs, for the usual number of people or meals.
-- For these, mins is the work on one visit without driving, and pack_cents is for each guest, meal or person.
alter table public.menu_costs
  add column usual int not null default 0 check (usual >= 0),
  add column other_cents int not null default 0 check (other_cents >= 0),
  add column kitchen_mins double precision not null default 0 check (kitchen_mins >= 0);
