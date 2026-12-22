create table public.writer_profiles (
  user_id text primary key,
  name text not null,
  status text not null default 'pending' constraint writer_profiles_status_valid check (status in ('pending','active','blocked')),
  created_at timestamptz not null default now()
);
create table public.writer_applications (
  order_id integer not null references public.orders(id) on delete cascade,
  writer_id text not null references public.writer_profiles(user_id),
  applied_at timestamptz not null default now(),
  primary key (order_id, writer_id)
);
create index writer_applications_writer_idx on public.writer_applications (writer_id, applied_at desc);

create table public.writer_assignments (
  id uuid primary key default gen_random_uuid(),
  order_id integer not null references public.orders(id) on delete cascade,
  writer_id text not null references public.writer_profiles(user_id),
  assigned_by text not null,
  fee_cents integer not null constraint writer_assignments_fee_valid check (fee_cents >= 0),
  due_at timestamptz not null,
  assigned_at timestamptz not null default now(),
  released_at timestamptz
);
create unique index writer_assignments_one_live on public.writer_assignments (order_id) where released_at is null;
create index writer_assignments_by_writer on public.writer_assignments (writer_id, assigned_at desc);

create table public.writer_files (
  id uuid primary key,
  assignment_id uuid not null references public.writer_assignments(id) on delete cascade,
  kind text not null constraint writer_files_kind_valid check (kind in ('draft','final','material')),
  name text not null,
  size bigint not null constraint writer_files_size_valid check (size > 0),
  blob_key text not null unique,
  created_at timestamptz not null default now()
);
create index writer_files_assignment_idx on public.writer_files (assignment_id, created_at desc);

create table public.writer_extensions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.writer_assignments(id) on delete cascade,
  draft_id uuid not null references public.writer_files(id) on delete cascade,
  requested_due_at timestamptz not null,
  reason text not null,
  status text not null default 'pending' constraint writer_extensions_status_valid check (status in ('pending','approved','declined')),
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by text
);
create unique index writer_extensions_one_pending on public.writer_extensions (assignment_id) where status = 'pending';
create index writer_extensions_assignment_idx on public.writer_extensions (assignment_id, requested_at desc);

create table public.writer_messages (
  id serial primary key,
  assignment_id uuid not null references public.writer_assignments(id) on delete cascade,
  channel text not null,
  sender text not null,
  body text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint writer_messages_channel_valid check (
    (channel = 'team' and sender in ('staff','writer')) or
    (channel = 'client' and sender in ('client','writer'))
  )
);
create index writer_messages_thread_idx on public.writer_messages (assignment_id, channel, id);

alter table public.writer_profiles enable row level security;
alter table public.writer_applications enable row level security;
alter table public.writer_assignments enable row level security;
alter table public.writer_files enable row level security;
alter table public.writer_extensions enable row level security;
alter table public.writer_messages enable row level security;

revoke all on public.writer_profiles, public.writer_applications, public.writer_assignments,
  public.writer_files, public.writer_extensions, public.writer_messages from public;
revoke all on sequence public.writer_messages_id_seq from public;
do $$
declare api_role text;
begin
  for api_role in select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role')
  loop
    execute format('revoke all on public.writer_profiles, public.writer_applications, public.writer_assignments, public.writer_files, public.writer_extensions, public.writer_messages from %I', api_role);
    execute format('revoke all on sequence public.writer_messages_id_seq from %I', api_role);
  end loop;
end;
$$;

-- Classify the requested portal only when a new email account is created.
-- Staff approval is required before the account can access order information.
create schema writerswave_private;
revoke all on schema writerswave_private from public;
create function writerswave_private.classify_writer_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is not null
    and new.raw_user_meta_data ->> 'registration_portal' = 'writerswave'
    and coalesce(new.raw_app_meta_data ->> 'provider', 'email') = 'email'
    and coalesce(new.raw_app_meta_data -> 'roles', '[]'::jsonb) = '[]'::jsonb
  then
    new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb) || '{"roles":["writer"]}'::jsonb;
    insert into public.writer_profiles (user_id, name)
    values (new.id::text, left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), 'Writer'), 100));
  end if;
  return new;
end;
$$;
revoke all on function writerswave_private.classify_writer_signup() from public;
do $$
begin
  if to_regclass('auth.users') is not null then
    execute 'create trigger writerswave_registration before insert on auth.users
      for each row execute function writerswave_private.classify_writer_signup()';
  end if;
end;
$$;
