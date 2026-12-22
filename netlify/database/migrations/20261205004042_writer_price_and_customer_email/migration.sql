alter table public.writer_assignments
  add column fee_increase_cents integer not null default 0
  constraint writer_assignments_fee_increase_valid check (fee_increase_cents >= 0);

create table public.writer_price_increases (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  assignment_id uuid not null references public.writer_assignments(id) on delete cascade,
  cents integer not null check (cents > 0),
  created_by text not null,
  created_at timestamptz not null default clock_timestamp()
);
create index writer_price_increases_assignment_idx on public.writer_price_increases (assignment_id);

alter table public.writer_finance_entries
  drop constraint writer_finance_entries_kind_check,
  drop constraint writer_finance_entry_amount_valid,
  add constraint writer_finance_entries_kind_check
    check (kind in ('earning', 'price-increase', 'tip', 'bonus', 'fine', 'fine-reversal')),
  add constraint writer_finance_entry_amount_valid check (
    (kind = 'earning' and cents >= 0)
    or (kind in ('price-increase', 'tip', 'bonus', 'fine-reversal') and cents > 0)
    or (kind = 'fine' and cents < 0)
  );

create function writerswave_private.post_writer_price_increases(order_key integer)
returns void
language plpgsql
set search_path = ''
as $$
declare target record;
begin
  select a.id, a.writer_id into target
  from public.orders o join public.writer_assignments a on a.order_id = o.id
  where o.id = order_key and o.status <> 'cancelled'
    and (o.status = 'approved' or o.approved_at is not null)
    and a.released_at is null and a.decision = 'accepted';
  if not found then return; end if;
  if not exists (
    select 1 from public.writer_price_increases p
    where p.assignment_id = target.id
      and not exists (select 1 from public.writer_finance_entries e where e.id = p.id)
  ) then return; end if;

  perform 1 from public.writer_profiles where user_id = target.writer_id for update;
  insert into public.writer_finance_entries
    (id, writer_id, order_id, assignment_id, kind, cents, reason, created_by, created_at)
  select p.id, target.writer_id, order_key, target.id, 'price-increase',
    p.cents, 'Agreed writer price increase', p.created_by, clock_timestamp()
  from public.writer_price_increases p
  where p.assignment_id = target.id
  on conflict (id) do nothing;
end;
$$;

create function writerswave_private.track_writer_price_increases()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform writerswave_private.post_writer_price_increases(new.id);
  return new;
end;
$$;

create trigger writerswave_track_price_increases
  after update of status, approved_at on public.orders
  for each row when (new.status = 'approved' or new.approved_at is not null)
  execute function writerswave_private.track_writer_price_increases();

create function writerswave_private.increase_writer_price(
  assignment_key uuid, request_key uuid, increase_cents integer, staff_key text
)
returns table (outcome text, total_cents double precision)
language plpgsql
set search_path = ''
as $$
declare
  customer_order record;
  assignment public.writer_assignments%rowtype;
  previous public.writer_price_increases%rowtype;
begin
  select o.id, o.status into customer_order from public.orders o
  where o.id = (select a.order_id from public.writer_assignments a where a.id = assignment_key)
  for update;
  if not found then
    return query select 'unavailable'::text, null::double precision;
    return;
  end if;
  select a.* into assignment from public.writer_assignments a where a.id = assignment_key;

  select p.* into previous from public.writer_price_increases p where p.request_id = request_key;
  if found then
    if previous.assignment_id = assignment_key and previous.cents = increase_cents
      and previous.created_by = staff_key then
      return query select 'saved'::text, assignment.fee_cents::double precision + assignment.fee_increase_cents;
    else
      return query select 'request-used'::text, null::double precision;
    end if;
    return;
  end if;

  if assignment.id is null or assignment.released_at is not null
    or assignment.decision not in ('offered', 'accepted') or customer_order.status = 'cancelled' then
    return query select 'unavailable'::text, null::double precision;
    return;
  end if;
  if increase_cents is null or increase_cents <= 0
    or assignment.fee_increase_cents::bigint + increase_cents > 2147483647 then
    return query select 'invalid-amount'::text, null::double precision;
    return;
  end if;

  insert into public.writer_price_increases (request_id, assignment_id, cents, created_by)
  values (request_key, assignment_key, increase_cents, staff_key)
  on conflict (request_id) do nothing;
  if not found then
    return query select 'request-used'::text, null::double precision;
    return;
  end if;

  update public.writer_assignments a
  set fee_increase_cents = a.fee_increase_cents + increase_cents
  where a.id = assignment_key
  returning a.* into assignment;
  perform writerswave_private.post_writer_price_increases(customer_order.id);
  return query select 'saved'::text, assignment.fee_cents::double precision + assignment.fee_increase_cents;
end;
$$;

create table public.support_order_email_threads (
  id uuid primary key default gen_random_uuid(),
  order_id integer not null references public.orders(id) on delete cascade,
  sender_thread_id text not null check (sender_thread_id ~ '^[A-Za-z0-9_-]{1,128}$'),
  recipient text not null,
  subject text not null,
  last_sent_at timestamptz not null default clock_timestamp(),
  constraint support_order_email_threads_conversation_key unique (order_id, sender_thread_id, recipient)
);
create index support_order_email_threads_activity_idx
  on public.support_order_email_threads (last_sent_at desc, id desc);

alter table public.writer_price_increases enable row level security;
alter table public.support_order_email_threads enable row level security;
revoke all on public.writer_price_increases, public.support_order_email_threads from public;
revoke all on function writerswave_private.post_writer_price_increases(integer),
  writerswave_private.track_writer_price_increases(),
  writerswave_private.increase_writer_price(uuid, uuid, integer, text) from public;
do $$
declare api_role text;
begin
  for api_role in select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role') loop
    execute format('revoke all on public.writer_price_increases, public.support_order_email_threads from %I', api_role);
  end loop;
end;
$$;
