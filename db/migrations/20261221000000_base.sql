-- What everything else stands on: who can sign in, and how the privacy rules know who is asking.
create schema if not exists auth;
create schema if not exists extensions;

-- The server reads as one of these two, never as itself, when it loads something for a person.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
grant usage on schema public, auth to anon, authenticated;
revoke create on schema public from public;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  created_at timestamptz not null default now()
);
-- One live code for each address in each browser that asked, so wrong guesses somewhere else cannot spoil it. Only scrambled copies are kept.
create table auth.codes (email text not null, ask text not null, hash text not null, tries int not null default 0, sent_at timestamptz not null default now(), expires_at timestamptz not null, primary key (email, ask));
-- One row for each signed-in browser. The key in the cookie is never stored, only a scrambled copy.
create table auth.sessions (
  hash text primary key, user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(), seen_at timestamptz not null default now(), expires_at timestamptz not null
);
create index on auth.sessions (user_id);
revoke all on auth.users, auth.codes, auth.sessions from public, anon, authenticated;

-- The person asking, set by the server for the length of one read.
create function auth.uid() returns uuid language sql stable set search_path = '' as
$$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
