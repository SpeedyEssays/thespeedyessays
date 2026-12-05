alter table public.writer_announcements
  add column removed_at timestamptz,
  add column removed_by text;

alter table public.writer_messages
  add column reply_required boolean not null default false,
  add column delivery_version integer check (delivery_version is null or delivery_version > 0);

create unique index writer_messages_delivery_once
  on public.writer_messages (assignment_id, delivery_version)
  where delivery_version is not null;

-- Keep unread conversations actionable without restoring old, read conversations.
update public.writer_messages
set reply_required = true
where sender <> 'writer' and read_at is null and removed_at is null;

create or replace function writerswave_private.track_writer_order_finances()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recipient record;
  started_at timestamptz;
  customer_due timestamptz;
  writer_share integer;
begin
  -- Checkout verifies the settled amount against price_cents, which is locked at payment.
  writer_share := round(new.price_cents::numeric * 2 / 5)::integer;

  if new.price_cents is distinct from old.price_cents then
    update public.writer_assignments wa
      set fee_cents = writer_share
      where wa.order_id = new.id and wa.released_at is null
        and not exists (
          select 1 from public.writer_finance_entries e
          where e.order_id = new.id and e.kind = 'earning'
        );
  end if;

  if new.paid_at is not null and new.status <> 'cancelled'
    and (new.status = 'approved' or new.approved_at is not null)
    and (old.paid_at is null or old.status is distinct from new.status) then
    select wa.id, wa.writer_id into recipient
    from public.writer_assignments wa
    where wa.order_id = new.id and wa.decision = 'accepted' and wa.released_at is null;

    if found then
      -- Payments and payouts lock the same profile before affecting the balance.
      perform 1 from public.writer_profiles where user_id = recipient.writer_id for update;
      insert into public.writer_finance_entries
        (writer_id, order_id, assignment_id, kind, cents, reason, created_at)
      values (recipient.writer_id, new.id, recipient.id, 'earning', writer_share,
        'Order approved and paid', clock_timestamp())
      on conflict (order_id) where kind = 'earning' do nothing;
      if found then
        update public.writer_assignments set fee_cents = writer_share where id = recipient.id;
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
      set due_at = started_at + greatest(customer_due - started_at, interval '0') / 5,
        revision_started_at = case when old.status is distinct from new.status then started_at
          else coalesce(revision_started_at, started_at) end
      where order_id = new.id and released_at is null and decision = 'accepted';
  end if;

  return new;
end;
$$;

create or replace trigger writerswave_track_order_finances
  after update of status, agreed_due_at, due_at, paid_at, price_cents on public.orders
  for each row execute function writerswave_private.track_writer_order_finances();

update public.writer_assignments wa
  set fee_cents = round(o.price_cents::numeric * 2 / 5)::integer
  from public.orders o
  where o.id = wa.order_id and wa.released_at is null and o.status <> 'cancelled'
    and not exists (
      select 1 from public.writer_finance_entries e where e.order_id = o.id and e.kind = 'earning'
    );
