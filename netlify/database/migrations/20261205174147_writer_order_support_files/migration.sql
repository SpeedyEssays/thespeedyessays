create table public.writer_support_files (
  id uuid primary key,
  assignment_id uuid not null references public.writer_assignments(id) on delete cascade,
  kind text not null constraint writer_support_files_kind_check
    check (kind in ('inspection', 'originality', 'grammar', 'other')),
  name text not null constraint writer_support_files_name_check
    check (char_length(name) between 1 and 200),
  size integer not null constraint writer_support_files_size_check
    check (size between 1 and 20971520),
  uploaded_by text not null,
  created_at timestamptz not null default now()
);
create index writer_support_files_assignment_idx
  on public.writer_support_files (assignment_id, created_at desc);
alter table public.writer_support_files enable row level security;
revoke all on public.writer_support_files from public;

do $$
declare api_role text;
begin
  for api_role in select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role') loop
    execute format('revoke all on public.writer_support_files from %I', api_role);
  end loop;
end;
$$;

create or replace function writerswave_private.can_access_writer_order_object(object_bucket text, object_name text, uploading boolean)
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
        and o.status not in ('approved', 'cancelled')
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
      and f.kind = 'brief' and f.removed_at is null and o.status not in ('approved', 'cancelled')
      and a.writer_id = session_writer_id
      and a.released_at is null and a.decision in ('offered', 'accepted')
  );
end;
$$;

create or replace function writerswave_private.can_access_writer_private_file(object_name text, uploading boolean)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  viewer_id uuid := (select auth.uid());
  owner_user text := split_part(object_name, '/', 1);
  purpose text := split_part(object_name, '/', 2);
  object_id uuid;
  roles jsonb;
  writer_state text;
begin
  if viewer_id is null or object_name !~
    '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/(application|chat|support)/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  then
    return false;
  end if;
  object_id := split_part(object_name, '/', 3)::uuid;

  select coalesce(u.raw_app_meta_data->'roles', '[]'::jsonb) into roles
  from auth.users u where u.id = viewer_id and u.deleted_at is null and u.email_confirmed_at is not null
    and (u.banned_until is null or u.banned_until <= statement_timestamp())
    and u.raw_app_meta_data->'staff_portal_blocked' is distinct from 'true'::jsonb;
  if not found then return false; end if;

  if purpose = 'support' then
    if roles ? 'admin' and not (roles ? 'writer') then
      if uploading then
        return exists (
          select 1 from public.writer_assignments a
          join public.orders o on o.id = a.order_id
          where a.id = owner_user::uuid and a.released_at is null
            and a.decision in ('offered', 'accepted') and o.status <> 'cancelled'
        );
      end if;
      return exists (
        select 1 from public.writer_support_files f
        where f.id = object_id and f.assignment_id = owner_user::uuid
      );
    end if;

    return not uploading and roles ? 'writer' and not (roles ? 'admin') and exists (
      select 1 from public.writer_support_files f
      join public.writer_assignments a on a.id = f.assignment_id
      join public.orders o on o.id = a.order_id
      join public.writer_profiles w on w.user_id = a.writer_id
      where f.id = object_id and a.id = owner_user::uuid and a.writer_id = viewer_id::text
        and w.status = 'active' and a.released_at is null and a.decision in ('offered', 'accepted')
        and o.status not in ('approved', 'cancelled')
    );
  end if;

  if roles ? 'admin' and not (roles ? 'writer') then
    if uploading then return false; end if;
    if purpose = 'application' then
      return exists (
        select 1 from public.writer_application_documents d
        join public.writer_assessments a on a.writer_id = d.writer_id
        where d.id = object_id and d.writer_id = owner_user and a.documents_submitted_at is not null
      );
    end if;
    return exists (
      select 1 from public.writer_messages m
      join public.writer_assignments a on a.id = m.assignment_id
      where m.attachment_id = object_id and m.channel = 'team' and m.sender = 'writer'
        and m.removed_at is null and a.writer_id = owner_user
    ) or exists (
      select 1 from public.writer_ticket_messages m
      join public.writer_support_tickets t on t.id = m.ticket_id
      where m.attachment_id = object_id and m.sender = 'writer'
        and m.removed_at is null and t.writer_id = owner_user
    );
  end if;

  if not (roles ? 'writer') or roles ? 'admin' or owner_user <> viewer_id::text then return false; end if;
  select w.status into writer_state from public.writer_profiles w where w.user_id = owner_user;
  if purpose = 'application' then
    if uploading then
      return writer_state = 'pending' and exists (
        select 1 from public.writer_assessments a where a.writer_id = owner_user
          and coalesce(a.essay_submitted_at, a.invited_at) is not null
          and a.documents_submitted_at is null and a.declined_at is null
      );
    end if;
    return writer_state = 'active' and exists (
      select 1 from public.writer_application_documents d where d.id = object_id and d.writer_id = owner_user
    );
  end if;
  if not uploading and exists (
    select 1 from public.writer_messages m
    join public.writer_assignments a on a.id = m.assignment_id
    join public.orders o on o.id = a.order_id
    where m.attachment_id = object_id and a.writer_id = owner_user
      and (o.status in ('approved', 'cancelled') or a.released_at is not null)
  ) then
    return false;
  end if;

  return writer_state in ('active', 'restricted') or (writer_state = 'pending' and exists (
    select 1 from public.writer_assessments a where a.writer_id = owner_user
      and coalesce(a.essay_submitted_at, a.documents_submitted_at) is not null and a.declined_at is null
  ));
end;
$$;
