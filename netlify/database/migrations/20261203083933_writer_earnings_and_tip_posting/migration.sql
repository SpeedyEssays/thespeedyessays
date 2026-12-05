alter table public.writer_finance_entries
  drop constraint writer_finance_entries_kind_check,
  add constraint writer_finance_entries_kind_check
    check (kind in ('earning', 'tip', 'bonus', 'fine', 'fine-reversal')),
  drop constraint writer_finance_entry_amount_valid,
  add constraint writer_finance_entry_amount_valid check (
    (kind = 'earning' and cents >= 0)
    or (kind in ('tip', 'bonus', 'fine-reversal') and cents > 0)
    or (kind = 'fine' and cents < 0)
  );

create unique index writer_finance_order_tip_idx
  on public.writer_finance_entries (order_id) where kind = 'tip';

-- Send only a refresh signal. The writer reads the amounts through the authenticated portal.
create function writerswave_private.notify_writer_finances(writer_key text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
    perform realtime.send('{}'::jsonb, 'changed', 'writerswave-finance:' || writer_key, true);
  end if;
exception when others then
  -- An unavailable broadcast must not roll back a payment or ledger entry.
  raise warning 'Writer finance refresh failed (SQLSTATE %)', sqlstate;
end;
$$;
revoke all on function writerswave_private.notify_writer_finances(text) from public;

do $$
begin
  if to_regclass('realtime.messages') is not null then
    create policy writerswave_writer_finance_receive
      on realtime.messages for select to authenticated
      using (
        extension = 'broadcast'
        and topic = (select realtime.topic())
        and topic = 'writerswave-finance:' || (select auth.uid())::text
      );
  end if;
end;
$$;

create function writerswave_private.notify_writer_finance_entry()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform writerswave_private.notify_writer_finances(new.writer_id);
  return new;
end;
$$;
revoke all on function writerswave_private.notify_writer_finance_entry() from public;

create trigger writer_finance_entry_refresh
  after insert on public.writer_finance_entries
  for each row execute function writerswave_private.notify_writer_finance_entry();

create function writerswave_private.post_writer_order_earning(order_key integer)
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
  where o.id = order_key
    and o.paid_at is not null and o.status <> 'cancelled'
    and (o.status = 'approved' or o.approved_at is not null)
    and a.released_at is null and a.decision = 'accepted'
    and not exists (
      select 1 from public.writer_finance_entries e
      where e.order_id = o.id and e.kind = 'earning'
    );

  if not found then
    return;
  end if;

  -- Use the same lock as fines and payout requests.
  perform 1 from public.writer_profiles where user_id = recipient.writer_id for update;
  insert into public.writer_finance_entries
    (writer_id, order_id, assignment_id, kind, cents, reason, created_at)
  values (recipient.writer_id, order_key, recipient.id, 'earning', recipient.share,
    'Order approved and paid', clock_timestamp())
  on conflict (order_id) where kind = 'earning' do nothing;

  if found then
    update public.writer_assignments set fee_cents = recipient.share where id = recipient.id;
  end if;
end;
$$;
revoke all on function writerswave_private.post_writer_order_earning(integer) from public;

create function writerswave_private.post_writer_order_tip(order_key integer)
returns void
language plpgsql
set search_path = ''
as $$
declare
  recipient record;
begin
  select coalesce(e.writer_id, a.writer_id) as writer_id,
    coalesce(e.assignment_id, a.id) as assignment_id, t.amount_cents, t.paid_at
    into recipient
  from public.order_tips t
  left join public.writer_finance_entries e on e.order_id = t.order_id and e.kind = 'earning'
  left join public.writer_assignments a on a.order_id = t.order_id
    and a.released_at is null and a.decision = 'accepted'
  where t.order_id = order_key and t.paid_at is not null
    and coalesce(e.writer_id, a.writer_id) is not null
    and not exists (
      select 1 from public.writer_finance_entries tip
      where tip.order_id = t.order_id and tip.kind = 'tip'
    );

  if not found then
    return;
  end if;

  perform 1 from public.writer_profiles where user_id = recipient.writer_id for update;
  insert into public.writer_finance_entries
    (writer_id, order_id, assignment_id, kind, cents, reason, created_at)
  values (recipient.writer_id, order_key, recipient.assignment_id, 'tip',
    recipient.amount_cents, 'Customer tip', recipient.paid_at)
  on conflict (order_id) where kind = 'tip' do nothing;
end;
$$;
revoke all on function writerswave_private.post_writer_order_tip(integer) from public;

create function writerswave_private.track_paid_writer_tip()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform writerswave_private.post_writer_order_tip(new.order_id);
  return new;
end;
$$;
revoke all on function writerswave_private.track_paid_writer_tip() from public;

create trigger writerswave_track_paid_tip
  after insert or update of paid_at on public.order_tips
  for each row when (new.paid_at is not null)
  execute function writerswave_private.track_paid_writer_tip();

create or replace function writerswave_private.track_writer_order_finances()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  started_at timestamptz;
  customer_due timestamptz;
  pending_writer text;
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
    if new.paid_at is not null then
      perform writerswave_private.post_writer_order_earning(new.id);
    elsif new.status is distinct from old.status
      or new.approved_at is distinct from old.approved_at
      or new.price_cents is distinct from old.price_cents then
      select writer_id into pending_writer from public.writer_assignments
      where order_id = new.id and released_at is null and decision = 'accepted';
      if found then
        perform writerswave_private.notify_writer_finances(pending_writer);
      end if;
    end if;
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
revoke all on function writerswave_private.track_writer_order_finances() from public;

create or replace trigger writerswave_track_order_finances
  after update of status, approved_at, agreed_due_at, due_at, paid_at, price_cents on public.orders
  for each row execute function writerswave_private.track_writer_order_finances();

-- Reconcile previously missed payments without moving or duplicating existing ledger entries.
select writerswave_private.post_writer_order_earning(o.id)
from public.orders o
join public.writer_assignments a on a.order_id = o.id
where o.paid_at is not null and o.status <> 'cancelled'
  and (o.status = 'approved' or o.approved_at is not null)
  and a.released_at is null and a.decision = 'accepted'
order by a.writer_id, o.id;

select writerswave_private.post_writer_order_tip(t.order_id)
from public.order_tips t
where t.paid_at is not null
order by t.order_id;
