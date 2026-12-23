-- How many more minutes of work each extra guest, meal or person takes. Null means the app's own estimate; 0 means the time never changes.
alter table public.menu_costs add column each_mins double precision check (each_mins >= 0);
