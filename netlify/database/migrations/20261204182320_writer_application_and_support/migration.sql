alter table public.writer_assessments
  add column documents_submitted_at timestamptz,
  add constraint writer_assessment_documents_after_essay check (
    documents_submitted_at is null or
      (essay_submitted_at is not null and documents_submitted_at >= essay_submitted_at)
  );

create table public.writer_application_documents (
  id uuid primary key,
  writer_id text not null references public.writer_assessments(writer_id) on delete cascade,
  kind text not null check (kind in ('identity', 'qualification', 'apa', 'mla', 'chicago', 'harvard')),
  identity_kind text,
  name text not null check (char_length(name) between 1 and 200),
  size integer not null check (size between 1 and 20971520),
  constraint writer_application_documents_writer_kind unique (writer_id, kind),
  constraint writer_application_identity_kind check (
    (kind = 'identity' and identity_kind is not null and identity_kind in ('national-id', 'driving-license', 'passport'))
    or (kind <> 'identity' and identity_kind is null)
  )
);
alter table public.writer_application_documents enable row level security;
revoke all on public.writer_application_documents from public;

create or replace function writerswave_private.require_submitted_assessment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.writer_assessments
    where writer_id = new.user_id and essay_submitted_at is not null
      and documents_submitted_at is not null and declined_at is null
  ) then
    raise exception 'This writer must submit their assessment and documents before approval.';
  end if;
  return new;
end;
$$;
revoke all on function writerswave_private.require_submitted_assessment() from public;

alter table public.writer_files drop constraint writer_files_kind_valid,
  add constraint writer_files_kind_valid
    check (kind in ('draft', 'final', 'material', 'inspection', 'originality'));

alter table public.writer_support_tickets drop constraint writer_support_tickets_category_check,
  add constraint writer_support_tickets_category_check
    check (category in ('payout', 'order', 'account', 'other', 'application-review', 'account-verification', 'writer-manager'));
create unique index writer_support_manager_one_thread on public.writer_support_tickets (writer_id)
  where category = 'writer-manager';

alter table public.writer_messages
  add column attachment_id uuid unique,
  add column attachment_name text,
  add column attachment_size integer,
  add constraint writer_team_message_attachment_valid check (
    (attachment_id is null and attachment_name is null and attachment_size is null)
    or (attachment_id is not null and attachment_name is not null and attachment_size is not null
      and char_length(attachment_name) between 1 and 200 and attachment_size between 1 and 20971520
      and channel = 'team' and sender = 'writer')
  );

alter table public.writer_ticket_messages
  add column attachment_id uuid unique,
  add column attachment_name text,
  add column attachment_size integer,
  add constraint writer_ticket_attachment_valid check (
    (attachment_id is null and attachment_name is null and attachment_size is null)
    or (attachment_id is not null and attachment_name is not null and attachment_size is not null
      and char_length(attachment_name) between 1 and 200 and attachment_size between 1 and 20971520
      and sender = 'writer')
  );

create function writerswave_private.can_access_writer_private_file(object_name text, uploading boolean)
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
    '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/(application|chat)/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  then
    return false;
  end if;
  object_id := split_part(object_name, '/', 3)::uuid;

  select coalesce(u.raw_app_meta_data->'roles', '[]'::jsonb) into roles
  from auth.users u where u.id = viewer_id and u.deleted_at is null and u.email_confirmed_at is not null
    and (u.banned_until is null or u.banned_until <= statement_timestamp())
    and u.raw_app_meta_data->'staff_portal_blocked' is distinct from 'true'::jsonb;
  if not found then return false; end if;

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
          and a.essay_submitted_at is not null and a.documents_submitted_at is null and a.declined_at is null
      );
    end if;
    return writer_state = 'active' and exists (
      select 1 from public.writer_application_documents d where d.id = object_id and d.writer_id = owner_user
    );
  end if;
  return writer_state in ('active', 'restricted') or (writer_state = 'pending' and exists (
    select 1 from public.writer_assessments a where a.writer_id = owner_user
      and a.essay_submitted_at is not null and a.declined_at is null
  ));
end;
$$;
revoke all on function writerswave_private.can_access_writer_private_file(text, boolean) from public;

do $$
declare api_role text;
begin
  for api_role in select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role') loop
    execute format('revoke all on public.writer_application_documents from %I', api_role);
  end loop;
  if to_regclass('storage.objects') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('writerswave-private', 'writerswave-private', false, 20971520, array[
      'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain'
    ])
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
    grant execute on function writerswave_private.can_access_writer_private_file(text, boolean) to authenticated;
    create policy writerswave_private_file_upload on storage.objects for insert to authenticated
      with check (bucket_id = 'writerswave-private' and writerswave_private.can_access_writer_private_file(name, true));
    create policy writerswave_private_file_read on storage.objects for select to authenticated
      using (bucket_id = 'writerswave-private' and writerswave_private.can_access_writer_private_file(name, false));
  end if;
end;
$$;
