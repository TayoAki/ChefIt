-- What people tell us is wrong, and what broke by itself. Only the server reads or writes these.
create table public.reports (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null, email text not null default '', page text not null default '', device text not null default '', body text not null,
  sorted boolean not null default false, created_at timestamptz not null default now()
);
create table public.problems (
  key text primary key, place text not null, message text not null, page text not null default '', browser boolean not null default false, count int not null default 1,
  sorted boolean not null default false, first_at timestamptz not null default now(), last_at timestamptz not null default now()
);
alter table public.reports enable row level security; revoke all on public.reports from anon, authenticated;
alter table public.problems enable row level security; revoke all on public.problems from anon, authenticated;
