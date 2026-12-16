create table public.orders (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(trim(name)) between 2 and 100),
  contacts text not null check (char_length(trim(contacts)) between 5 and 200),
  work_type text not null check (work_type in ('composition','painting','typography','drawings')),
  message text not null default '' check (char_length(message) <= 2000),
  consent boolean not null check (consent)
);
alter table public.orders enable row level security;
revoke all on public.orders from anon, authenticated;
grant insert (name, contacts, work_type, message, consent) on public.orders to anon;
create policy "Public order submission" on public.orders for insert to anon with check (consent);
