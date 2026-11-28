alter table public.orders add column placement_file_ids jsonb not null default '[]'::jsonb;
alter table public.order_files alter column size type bigint;

alter table public.order_messages
  add column attachment_key text unique,
  add column attachment_name text,
  add column attachment_size integer,
  add constraint order_messages_attachment_valid check (
    (attachment_key is null and attachment_name is null and attachment_size is null) or
    (attachment_key is not null and attachment_name is not null and attachment_size is not null and attachment_size between 1 and 4194304)
  );
alter table public.chat_messages
  add column attachment_key text unique,
  add column attachment_name text,
  add column attachment_size integer,
  add constraint chat_messages_attachment_valid check (
    (attachment_key is null and attachment_name is null and attachment_size is null) or
    (attachment_key is not null and attachment_name is not null and attachment_size is not null and attachment_size between 1 and 4194304)
  );

create table public.order_edit_requests (
  id uuid primary key default gen_random_uuid(),
  order_id integer not null references public.orders(id) on delete cascade,
  state text not null default 'pending' constraint order_edit_requests_state_valid check (state in ('pending','granted','declined','applied')),
  note text not null default '',
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by text,
  applied_at timestamptz
);
create index order_edit_requests_order_requested_idx on public.order_edit_requests (order_id, requested_at desc);
create unique index order_edit_requests_one_open on public.order_edit_requests (order_id) where state in ('pending','granted');

create table public.google_welcome_emails (
  user_id text primary key,
  preexisting boolean not null default false,
  processed_at timestamptz not null default now()
);
alter table public.order_edit_requests enable row level security;
alter table public.google_welcome_emails enable row level security;
revoke all on public.order_edit_requests, public.google_welcome_emails from public;

do $$
declare
  api_role text;
begin
  for api_role in select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role')
  loop
    execute format('revoke all on public.order_edit_requests, public.google_welcome_emails from %I', api_role);
  end loop;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'auth' and table_name = 'users' and column_name = 'raw_app_meta_data'
  ) then
    insert into public.google_welcome_emails (user_id, preexisting)
    select id::text, true from auth.users where raw_app_meta_data->>'provider' = 'google'
    on conflict do nothing;
  end if;
end;
$$;
