-- Stripe repeats its first answer when a request comes back with the same key. After a clear "no", the next try needs a new one.
alter table public.payments add column tries int not null default 0;
