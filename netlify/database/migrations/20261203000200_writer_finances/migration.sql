alter table public.writer_profiles
  add column writer_number integer generated always as identity (start with 40001) unique,
  add column phone_country text check (phone_country is null or phone_country ~ '^[A-Z]{2}$');

alter table public.writer_assignments add column revision_started_at timestamptz;

create table public.writer_payout_requests (
  id uuid primary key,
  writer_id text not null references public.writer_profiles(user_id),
  amount_cents integer not null check (amount_cents >= 10000),
  opening_cents bigint not null,
  remaining_cents bigint not null check (remaining_cents >= 0),
  method text not null check (method in ('paypal', 'payoneer')),
  email text not null,
  requested_at timestamptz not null default now(),
  expected_on date not null,
  status text not null default 'requested' check (status in ('requested', 'sent', 'declined')),
  reviewed_at timestamptz,
  reviewed_by text,
  resolution text,
  constraint writer_payout_request_review_valid check (
    (status = 'requested' and reviewed_at is null and reviewed_by is null and resolution is null)
    or (status <> 'requested' and reviewed_at is not null and reviewed_by is not null and resolution is not null)
  )
);
create index writer_payout_requests_writer_idx on public.writer_payout_requests (writer_id, requested_at desc);
create index writer_payout_requests_queue_idx on public.writer_payout_requests (status, requested_at);

create table public.writer_finance_entries (
  id uuid primary key default gen_random_uuid(),
  writer_id text not null references public.writer_profiles(user_id),
  -- Keep order and assignment references on financial statements after archival.
  order_id integer not null,
  assignment_id uuid not null,
  kind text not null check (kind in ('earning', 'bonus', 'fine', 'fine-reversal')),
  cents integer not null,
  reason text not null,
  created_by text,
  created_at timestamptz not null default now(),
  statement_id uuid references public.writer_payout_requests(id),
  reverses_id uuid unique references public.writer_finance_entries(id),
  constraint writer_finance_entry_amount_valid check (
    (kind = 'earning' and cents >= 0)
    or (kind in ('bonus', 'fine-reversal') and cents > 0)
    or (kind = 'fine' and cents < 0)
  ),
  constraint writer_finance_entry_reversal_valid check ((kind = 'fine-reversal') = (reverses_id is not null))
);
create unique index writer_finance_order_earning_idx on public.writer_finance_entries (order_id) where kind = 'earning';
create index writer_finance_entries_writer_idx on public.writer_finance_entries (writer_id, statement_id, created_at desc);
create index writer_finance_entries_order_idx on public.writer_finance_entries (order_id, writer_id);
create index writer_finance_entries_statement_idx on public.writer_finance_entries (statement_id) where statement_id is not null;

alter table public.writer_payout_requests enable row level security;
alter table public.writer_finance_entries enable row level security;
revoke all on public.writer_payout_requests, public.writer_finance_entries from public;
do $$
declare api_role text;
begin
  for api_role in select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role')
  loop
    execute format('revoke all on public.writer_payout_requests, public.writer_finance_entries from %I', api_role);
  end loop;
end;
$$;

create function writerswave_private.track_writer_order_finances()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recipient record;
  started_at timestamptz;
  customer_due timestamptz;
begin
  if new.status = 'approved' and old.status is distinct from new.status then
    select wa.id, wa.writer_id, wa.fee_cents into recipient
    from public.writer_assignments wa
    where wa.order_id = new.id and wa.decision = 'accepted' and wa.released_at is null;

    if found then
      -- Payouts use the same profile lock before calculating or reserving funds.
      perform 1 from public.writer_profiles where user_id = recipient.writer_id for update;
      insert into public.writer_finance_entries
        (writer_id, order_id, assignment_id, kind, cents, reason, created_at)
      values (recipient.writer_id, new.id, recipient.id, 'earning', recipient.fee_cents,
        'Order approved', clock_timestamp())
      on conflict (order_id) where kind = 'earning' do nothing;
    end if;
  end if;

  if new.status = 'revision' and (
    old.status is distinct from new.status
    or coalesce(old.agreed_due_at, old.due_at) is distinct from coalesce(new.agreed_due_at, new.due_at)
  ) then
    started_at := clock_timestamp();
    customer_due := coalesce(new.agreed_due_at, new.due_at);
    update public.writer_assignments
      set due_at = started_at + greatest(customer_due - started_at, interval '0') / 5,
        revision_started_at = case when old.status is distinct from new.status then started_at
          else coalesce(revision_started_at, started_at) end
      where order_id = new.id and released_at is null and decision = 'accepted';
  end if;

  return new;
end;
$$;

revoke all on function writerswave_private.track_writer_order_finances() from public;
create trigger writerswave_track_order_finances
  after update of status, agreed_due_at, due_at on public.orders
  for each row execute function writerswave_private.track_writer_order_finances();

-- Previous approvals seed the opening earnings for existing writers.
insert into public.writer_finance_entries
  (writer_id, order_id, assignment_id, kind, cents, reason, created_at)
select wa.writer_id, o.id, wa.id, 'earning', wa.fee_cents, 'Order approved',
  coalesce(o.approved_at, o.updated_at)
from public.orders o
join public.writer_assignments wa on wa.order_id = o.id
where o.status = 'approved' and wa.decision = 'accepted' and wa.released_at is null
on conflict (order_id) where kind = 'earning' do nothing;
