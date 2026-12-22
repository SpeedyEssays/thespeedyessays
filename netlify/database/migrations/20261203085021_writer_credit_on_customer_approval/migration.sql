-- A writer's approved earnings are independent of the customer's balance.
create table public.writer_finance_updates (
  id uuid primary key default gen_random_uuid(),
  writer_id text not null unique references public.writer_profiles(user_id) on delete cascade,
  revision bigint not null default 1
);

alter table public.writer_finance_updates enable row level security;
revoke all on public.writer_finance_updates from public;

do $$
declare api_role text;
begin
  for api_role in select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role') loop
    execute format('revoke all on public.writer_finance_updates from %I', api_role);
  end loop;

  if to_regprocedure('auth.uid()') is not null then
    grant select on public.writer_finance_updates to authenticated;
    create policy writerswave_own_finance_updates on public.writer_finance_updates
      for select to authenticated using (writer_id = (select auth.uid())::text);
  end if;

  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.writer_finance_updates;
  end if;

  if to_regclass('realtime.messages') is not null then
    drop policy if exists writerswave_writer_finance_receive on realtime.messages;
  end if;
end;
$$;

create or replace function writerswave_private.notify_writer_finances(writer_key text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  insert into public.writer_finance_updates (writer_id) values (writer_key)
  on conflict (writer_id) do update
    set revision = writer_finance_updates.revision + 1;
exception when others then
  -- A failed refresh signal must not roll back a ledger entry.
  raise warning 'Writer finance refresh failed (SQLSTATE %)', sqlstate;
end;
$$;

create trigger writer_payout_request_refresh
  after insert or update of status on public.writer_payout_requests
  for each row execute function writerswave_private.notify_writer_finance_entry();

create or replace function writerswave_private.post_writer_order_earning(order_key integer)
returns void
language plpgsql
set search_path = ''
as $$
declare
  recipient record;
begin
  select a.id, a.writer_id, round(o.price_cents::numeric * 2 / 5)::integer as share
    into recipient
  from public.orders o
  join public.writer_assignments a on a.order_id = o.id
  where o.id = order_key and o.status <> 'cancelled'
    and (o.status = 'approved' or o.approved_at is not null)
    and a.released_at is null and a.decision = 'accepted'
    and not exists (
      select 1 from public.writer_finance_entries e
      where e.order_id = o.id and e.kind = 'earning'
    );

  if not found then
    return;
  end if;

  perform 1 from public.writer_profiles where user_id = recipient.writer_id for update;
  insert into public.writer_finance_entries
    (writer_id, order_id, assignment_id, kind, cents, reason, created_at)
  values (recipient.writer_id, order_key, recipient.id, 'earning', recipient.share,
    'Order approved by customer', clock_timestamp())
  on conflict (order_id) where kind = 'earning' do nothing;

  if found then
    update public.writer_assignments set fee_cents = recipient.share where id = recipient.id;
  end if;
end;
$$;

create or replace function writerswave_private.track_writer_order_finances()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  started_at timestamptz;
  customer_due timestamptz;
begin
  if new.price_cents is distinct from old.price_cents then
    update public.writer_assignments a
      set fee_cents = (round(new.price_cents::numeric * 2 / 5))::integer
      where a.order_id = new.id and a.released_at is null
        and not exists (
          select 1 from public.writer_finance_entries e
          where e.order_id = new.id and e.kind = 'earning'
        );
  end if;

  if new.status <> 'cancelled' and (new.status = 'approved' or new.approved_at is not null) then
    perform writerswave_private.post_writer_order_earning(new.id);
  end if;

  if new.status = 'revision' and (
    old.status is distinct from new.status
    or coalesce(old.agreed_due_at, old.due_at) is distinct from coalesce(new.agreed_due_at, new.due_at)
  ) then
    started_at := clock_timestamp();
    customer_due := coalesce(new.agreed_due_at, new.due_at);
    update public.writer_assignments
      set due_at = case when customer_due <= started_at then customer_due
        else started_at + (customer_due - started_at) / 5 end,
        revision_started_at = case when old.status is distinct from new.status then started_at
          else coalesce(revision_started_at, started_at) end
      where order_id = new.id and released_at is null and decision = 'accepted';
  end if;

  return new;
end;
$$;

create or replace trigger writerswave_track_order_finances
  after update of status, approved_at, agreed_due_at, due_at, price_cents on public.orders
  for each row execute function writerswave_private.track_writer_order_finances();

-- Record missing approved work, preserving existing postings and payout statements.
select writerswave_private.post_writer_order_earning(o.id)
from public.orders o
join public.writer_assignments a on a.order_id = o.id
where o.status <> 'cancelled' and (o.status = 'approved' or o.approved_at is not null)
  and a.released_at is null and a.decision = 'accepted'
order by a.writer_id, o.id;
