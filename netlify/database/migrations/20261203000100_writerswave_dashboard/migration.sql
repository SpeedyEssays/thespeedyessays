alter table public.writer_profiles
  add column phone text check (phone is null or phone ~ '^\+[1-9][0-9]{6,14}$'),
  add column announcements_read_at timestamptz;

-- Keep existing assignments active when the offer workflow is deployed.
alter table public.writer_assignments
  add column decision text not null default 'accepted'
    check (decision in ('offered', 'accepted', 'rejected')),
  add column decided_at timestamptz,
  add column rejection_reason text,
  add constraint writer_assignments_rejection_valid check (
    (decision = 'rejected' and released_at is not null and decided_at is not null
      and rejection_reason is not null
      and rejection_reason in ('complexity', 'deadline', 'other'))
    or (decision <> 'rejected' and rejection_reason is null)
  );

alter table public.writer_messages
  add column support_name text,
  add column removed_at timestamptz,
  add column removed_by text;

create table public.writer_payout_accounts (
  writer_id text primary key references public.writer_profiles(user_id) on delete cascade,
  method text not null check (method in ('payoneer', 'paypal')),
  email text not null,
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  confirmed_at timestamptz,
  reviewed_by text
);

create table public.writer_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  created_by text not null,
  created_at timestamptz not null default now()
);
create index writer_announcements_recent_idx on public.writer_announcements (created_at desc);

create table public.writer_support_tickets (
  id uuid primary key default gen_random_uuid(),
  writer_id text not null references public.writer_profiles(user_id) on delete cascade,
  category text not null check (category in ('payout', 'order', 'account', 'other')),
  subject text not null,
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index writer_support_tickets_writer_idx on public.writer_support_tickets (writer_id, updated_at desc);
create index writer_support_tickets_queue_idx on public.writer_support_tickets (status, updated_at desc);

create table public.writer_ticket_messages (
  id serial primary key,
  ticket_id uuid not null references public.writer_support_tickets(id) on delete cascade,
  sender text not null check (sender in ('writer', 'staff')),
  body text not null,
  support_name text,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  removed_at timestamptz,
  removed_by text
);
create index writer_ticket_messages_thread_idx on public.writer_ticket_messages (ticket_id, id);

alter table public.writer_payout_accounts enable row level security;
alter table public.writer_announcements enable row level security;
alter table public.writer_support_tickets enable row level security;
alter table public.writer_ticket_messages enable row level security;

revoke all on public.writer_payout_accounts, public.writer_announcements,
  public.writer_support_tickets, public.writer_ticket_messages from public;
revoke all on sequence public.writer_ticket_messages_id_seq from public;
do $$
declare api_role text;
begin
  for api_role in select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role')
  loop
    execute format('revoke all on public.writer_payout_accounts, public.writer_announcements,
      public.writer_support_tickets, public.writer_ticket_messages from %I', api_role);
    execute format('revoke all on sequence public.writer_ticket_messages_id_seq from %I', api_role);
  end loop;
end;
$$;
