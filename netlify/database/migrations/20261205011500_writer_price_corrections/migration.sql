alter table public.writer_price_increases
  add column corrected_cents integer
  constraint writer_price_increases_corrected_cents_valid check (corrected_cents >= 0);

create table public.writer_price_corrections (
  id uuid primary key,
  increase_id uuid not null references public.writer_price_increases(id) on delete cascade,
  previous_cents integer not null check (previous_cents >= 0),
  cents integer not null constraint writer_price_corrections_amount_valid
    check (cents >= 0 and cents <> previous_cents),
  corrected_by text not null,
  created_at timestamptz not null default clock_timestamp()
);
create index writer_price_corrections_increase_idx on public.writer_price_corrections (increase_id);
alter table public.writer_price_corrections enable row level security;
revoke all on public.writer_price_corrections from public;
do $$
declare api_role text;
begin
  for api_role in select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role') loop
    execute format('revoke all on public.writer_price_corrections from %I', api_role);
  end loop;
end;
$$;

alter table public.writer_finance_entries
  drop constraint writer_finance_entries_kind_check,
  drop constraint writer_finance_entry_amount_valid,
  add constraint writer_finance_entries_kind_check
    check (kind in ('earning', 'price-increase', 'price-correction', 'tip', 'bonus', 'fine', 'fine-reversal')),
  add constraint writer_finance_entry_amount_valid check (
    (kind = 'earning' and cents >= 0)
    or (kind in ('price-increase', 'tip', 'bonus', 'fine-reversal') and cents > 0)
    or (kind = 'fine' and cents < 0)
    or (kind = 'price-correction' and cents <> 0)
  );

create or replace function writerswave_private.post_writer_price_increases(order_key integer)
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
      and coalesce(p.corrected_cents, p.cents) > 0
      and not exists (select 1 from public.writer_finance_entries e where e.id = p.id)
  ) then return; end if;

  perform 1 from public.writer_profiles where user_id = target.writer_id for update;
  insert into public.writer_finance_entries
    (id, writer_id, order_id, assignment_id, kind, cents, reason, created_by, created_at)
  select p.id, target.writer_id, order_key, target.id, 'price-increase',
    coalesce(p.corrected_cents, p.cents), 'Agreed writer price increase', p.created_by, clock_timestamp()
  from public.writer_price_increases p
  where p.assignment_id = target.id and coalesce(p.corrected_cents, p.cents) > 0
    and not exists (select 1 from public.writer_finance_entries e where e.id = p.id)
  on conflict (id) do nothing;
end;
$$;

create function writerswave_private.correct_writer_price_increase(
  assignment_key uuid, increase_key uuid, request_key uuid,
  expected_cents integer, new_cents integer, staff_key text
)
returns table (outcome text, total_cents double precision)
language plpgsql
set search_path = ''
as $$
declare
  customer_order record;
  assignment public.writer_assignments%rowtype;
  target_increase public.writer_price_increases%rowtype;
  prior_request public.writer_price_corrections%rowtype;
  current_cents integer;
  difference integer;
begin
  -- Serialize changes with approvals, other price changes, and assignment releases.
  select o.id, o.status into customer_order from public.orders o
  where o.id = (select a.order_id from public.writer_assignments a where a.id = assignment_key)
  for update;
  if not found then
    return query select 'unavailable'::text, null::double precision;
    return;
  end if;
  select a.* into assignment from public.writer_assignments a where a.id = assignment_key;
  select p.* into target_increase from public.writer_price_increases p
  where p.id = increase_key and p.assignment_id = assignment_key;
  if not found or assignment.id is null then
    return query select 'unavailable'::text, null::double precision;
    return;
  end if;

  select c.* into prior_request from public.writer_price_corrections c where c.id = request_key;
  if found then
    if prior_request.increase_id = increase_key and prior_request.previous_cents = expected_cents
      and prior_request.cents = new_cents and prior_request.corrected_by = staff_key then
      return query select 'saved'::text, assignment.fee_cents::double precision + assignment.fee_increase_cents;
    else
      return query select 'request-used'::text, null::double precision;
    end if;
    return;
  end if;

  if assignment.released_at is not null or assignment.decision not in ('offered', 'accepted')
    or customer_order.status = 'cancelled' then
    return query select 'unavailable'::text, null::double precision;
    return;
  end if;
  current_cents := coalesce(target_increase.corrected_cents, target_increase.cents);
  if current_cents is distinct from expected_cents then
    return query select 'stale'::text, null::double precision;
    return;
  end if;
  if new_cents is null or new_cents < 0
    or assignment.fee_increase_cents::bigint - current_cents + new_cents not between 0 and 2147483647 then
    return query select 'invalid-amount'::text, null::double precision;
    return;
  end if;
  if new_cents = current_cents then
    return query select 'saved'::text, assignment.fee_cents::double precision + assignment.fee_increase_cents;
    return;
  end if;
  difference := new_cents - current_cents;

  insert into public.writer_price_corrections (id, increase_id, previous_cents, cents, corrected_by)
  values (request_key, increase_key, current_cents, new_cents, staff_key)
  on conflict (id) do nothing;
  if not found then
    return query select 'request-used'::text, null::double precision;
    return;
  end if;

  update public.writer_price_increases p
  set corrected_cents = new_cents
  where p.id = increase_key;
  update public.writer_assignments a
  set fee_increase_cents = a.fee_increase_cents + difference
  where a.id = assignment_key
  returning a.* into assignment;

  if exists (select 1 from public.writer_finance_entries e where e.id = increase_key) then
    -- Credits on past statements are kept. The difference is a new ledger entry.
    perform 1 from public.writer_profiles where user_id = assignment.writer_id for update;
    insert into public.writer_finance_entries
      (id, writer_id, order_id, assignment_id, kind, cents, reason, created_by, created_at)
    values (request_key, assignment.writer_id, customer_order.id, assignment.id,
      'price-correction', difference, 'Writer price increase corrected by Support', staff_key, clock_timestamp());
  else
    perform writerswave_private.post_writer_price_increases(customer_order.id);
  end if;

  return query select 'saved'::text, assignment.fee_cents::double precision + assignment.fee_increase_cents;
end;
$$;

revoke all on function writerswave_private.correct_writer_price_increase(uuid, uuid, uuid, integer, integer, text) from public;
