alter table public.writer_profiles
  add column tier text not null default 'beginner'
    constraint writer_profiles_tier_valid
    check (tier in ('beginner', 'intermediate', 'advanced', 'expert'));

-- Snapshot the rate on each offer so it follows the assignment through approval.
alter table public.writer_assignments
  add column share_percent integer not null default 40
    constraint writer_assignments_share_percent_valid
    check (share_percent in (40, 45, 50, 55));

create or replace function writerswave_private.post_writer_order_earning(order_key integer)
returns void
language plpgsql
set search_path = ''
as $$
declare
  recipient record;
begin
  select a.id, a.writer_id, round(o.price_cents::numeric * a.share_percent / 100)::integer as share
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
      set fee_cents = (round(new.price_cents::numeric * a.share_percent / 100))::integer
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
