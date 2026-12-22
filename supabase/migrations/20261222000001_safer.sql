-- Limits on sign-in codes, proof that a phone number belongs to the person, and tidier privacy between chefs.

-- One row per try, so a limit can look back over minutes. Keys are hashed: no email or address is stored here.
create table public.tries (key text not null, at timestamptz not null default now());
create index on public.tries (key, at);

-- A number gets texts only after a code sent to it was typed in.
create table public.phones (
  user_id uuid not null references auth.users (id) on delete cascade, phone text not null,
  code text not null default '', tries int not null default 0, sent_at timestamptz not null default now(), verified_at timestamptz,
  primary key (user_id, phone)
);
-- Numbers that replied STOP. Only START from the same phone takes one off.
create table public.sms_stop (phone text primary key, at timestamptz not null default now());
do $$ declare t text; begin foreach t in array array['tries', 'phones', 'sms_stop'] loop
  execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t);
end loop; end $$;

alter table public.outbox add column expires_at timestamptz;
-- A credit is a refund that also lowers the bill, such as money given back after a meal.
alter table public.payments add column credit boolean not null default false;
-- Counts how often a chef connected Stripe, so a new connection never reuses the old account.
alter table public.chef_private add column stripe_no int not null default 0;

-- Each message remembers which chef it was written with, so a chef who takes over a request does not see the earlier chat.
alter table public.messages add column chef_id uuid references public.chefs (id);
update public.messages m set chef_id = b.chef_id from public.bookings b where b.id = m.booking_id;
alter table public.messages alter column chef_id set not null;
create function public.message_chef() returns trigger language plpgsql set search_path = '' as $$
begin new.chef_id := (select chef_id from public.bookings where id = new.booking_id); return new; end $$;
create trigger message_chef before insert on public.messages for each row execute function public.message_chef();
create function public.my_client_booking(b uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.bookings x where x.id = b and x.client_id = (select auth.uid())) $$;
revoke execute on function public.my_client_booking(uuid) from public;
grant execute on function public.my_client_booking(uuid) to authenticated, service_role;
drop policy "that chef and that client" on public.messages;
create policy "that chef and that client" on public.messages for select to authenticated using (chef_id = (select public.my_chef()) or public.my_client_booking(booking_id));

-- The site owner can take a review down.
alter table public.reviews add column removed boolean not null default false;
drop policy "everyone" on public.reviews;
create policy "everyone" on public.reviews for select using (not removed);

-- The chef's own grocery cost is not part of a sent quote.
update public.bookings set quote = case when quote->>'gmode' = 'cost' then quote - 'cover' else quote - 'cover' - 'gest' end where quote is not null;

-- Undoing a payment recorded by mistake can move a booking back to waiting for its deposit.
create or replace function public.check_step() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status and not (case old.status
    when 'new' then new.status in ('quoted', 'cancelled', 'declined')
    when 'quoted' then new.status in ('approved', 'changes', 'new', 'cancelled', 'declined')
    when 'changes' then new.status in ('quoted', 'new', 'cancelled', 'declined')
    when 'approved' then new.status in ('booked', 'quoted', 'cancelled', 'declined')
    when 'booked' then new.status in ('done', 'approved', 'quoted', 'cancelled', 'declined')
    else false end)
  then raise exception 'A booking cannot go from % to %', old.status, new.status using errcode = 'check_violation'; end if;
  return new;
end $$;
