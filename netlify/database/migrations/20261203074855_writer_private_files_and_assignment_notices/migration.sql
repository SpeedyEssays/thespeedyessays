-- Writers use their own authenticated session for the existing private buckets.
create function writerswave_private.can_access_writer_order_object(
  object_bucket text, object_name text, uploading boolean
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  session_writer_id text := (select auth.uid())::text;
  roles jsonb := (select auth.jwt())->'app_metadata'->'roles';
  assignment_key uuid;
  full_key text;
begin
  if session_writer_id is null or not coalesce(roles ? 'writer', false) or roles ? 'admin' then
    return false;
  end if;

  if not exists (
    select 1 from public.writer_profiles p
    where p.user_id = session_writer_id and p.status = 'active'
  ) then
    return false;
  end if;

  if object_bucket = 'customer-order-files' and object_name ~
    '^writerswave/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    assignment_key := split_part(object_name, '/', 2)::uuid;
    return exists (
      select 1 from public.writer_assignments a
      join public.orders o on o.id = a.order_id
      where a.id = assignment_key and a.writer_id = session_writer_id
        and a.released_at is null and a.decision = 'accepted'
        and o.status <> 'cancelled'
        and (not uploading or o.status in ('awaiting-payment', 'paid', 'writer-assigned',
          'in-progress', 'draft-ready', 'revision'))
    );
  end if;

  if uploading or object_bucket not in ('customer-order-files', 'order-files') then
    return false;
  end if;

  full_key := case when object_bucket = 'customer-order-files'
    then 'customer-order-files/' || object_name else object_name end;
  return exists (
    select 1 from public.order_files f
    join public.writer_assignments a on a.order_id = f.order_id
    join public.orders o on o.id = f.order_id
    where (f.blob_key = full_key or f.preview_blob_key = full_key)
      and f.kind = 'brief' and f.removed_at is null and o.status <> 'cancelled'
      and a.writer_id = session_writer_id
      and a.released_at is null and a.decision in ('offered', 'accepted')
  );
end;
$$;
revoke all on function writerswave_private.can_access_writer_order_object(text, text, boolean) from public;

do $$
begin
  if to_regclass('storage.objects') is not null then
    grant execute on function writerswave_private.can_access_writer_order_object(text, text, boolean)
      to authenticated;
    create policy writerswave_assigned_file_upload on storage.objects for insert to authenticated
      with check (
        bucket_id = 'customer-order-files'
        and writerswave_private.can_access_writer_order_object(bucket_id, name, true)
      );
    create policy writerswave_assigned_file_read on storage.objects for select to authenticated
      using (
        bucket_id in ('customer-order-files', 'order-files')
        and writerswave_private.can_access_writer_order_object(bucket_id, name, false)
      );
  end if;
end;
$$;

alter table public.writer_messages
  add column assignment_notice boolean not null default false;
create unique index writer_messages_assignment_notice_once
  on public.writer_messages (assignment_id) where assignment_notice;

create function writerswave_private.post_assignment_offer(offer_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if to_regclass('auth.users') is null then
    return;
  end if;
  insert into public.writer_messages (
    assignment_id, channel, sender, body, support_name, created_at, assignment_notice
  )
  select a.id, 'team', 'staff',
    E'Dear Writer,\n\nYou have been assigned this order. Please review all instructions and attachments carefully before proceeding. If any required materials, such as textbooks, course resources, or supporting documents, are missing, notify us immediately. Kindly confirm that you can complete the task and submit it within the agreed deadline.\n\nPlease note that your submission may undergo an additional review by our Quality Assurance (QA) team to ensure it meets our quality standards and all customer requirements before delivery.\n\nThank you!',
    coalesce(
      nullif(btrim(u.raw_app_meta_data->>'support_name'), ''),
      left(nullif(split_part(btrim(u.raw_user_meta_data->>'full_name'), ' ', 1), ''), 40)
    ),
    a.assigned_at, true
  from public.writer_assignments a
  join public.orders o on o.id = a.order_id
  left join auth.users u on u.id::text = a.assigned_by
  where a.id = offer_id and a.decision = 'offered'
    and a.released_at is null and o.status <> 'cancelled'
  on conflict (assignment_id) where assignment_notice do nothing;
end;
$$;
revoke all on function writerswave_private.post_assignment_offer(uuid) from public;

create function writerswave_private.notify_assignment_offer()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform writerswave_private.post_assignment_offer(new.id);
  return new;
end;
$$;
revoke all on function writerswave_private.notify_assignment_offer() from public;

create trigger writer_assignments_offer_message
  after insert on public.writer_assignments for each row
  when (new.decision = 'offered')
  execute function writerswave_private.notify_assignment_offer();

do $$
begin
  if to_regclass('auth.users') is not null then
    perform writerswave_private.post_assignment_offer(a.id)
    from public.writer_assignments a
    where a.decision = 'offered' and a.released_at is null;
  end if;
end;
$$;
