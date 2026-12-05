alter table public.writer_payout_accounts
  drop constraint writer_payout_accounts_method_check,
  add constraint writer_payout_accounts_method_check
    check (method in ('payoneer', 'paypal', 'skrill'));

alter table public.writer_payout_requests
  drop constraint writer_payout_requests_method_check,
  add constraint writer_payout_requests_method_check
    check (method in ('payoneer', 'paypal', 'skrill'));

alter table public.writer_verification_evidence
  add column document_path text,
  drop constraint writer_verification_document_valid,
  add constraint writer_verification_document_valid check (
    (document is null and document_path is null and document_name is null)
    or (
      document_name is not null
      and (
        (document_path is null and document is not null and octet_length(document) between 5 and 5242880)
        or (document is null and document_path is not null and document_path like verification_id::text || '/%')
      )
    )
  );

-- The Storage API can insert and inspect a writer's own pending upload. Only
-- current staff can read the final document, including after review.
create function writerswave_private.can_access_verification_object(
  object_name text, uploading boolean
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  session_user_id uuid := (select auth.uid());
  roles jsonb := (select auth.jwt())->'app_metadata'->'roles';
  request_key uuid;
begin
  if session_user_id is null
    or object_name !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  then
    return false;
  end if;

  request_key := split_part(object_name, '/', 1)::uuid;
  if coalesce(roles ? 'writer', false) and not coalesce(roles ? 'admin', false) then
    return exists (
      select 1 from public.writer_verifications v
      join public.writer_profiles w on w.user_id = v.writer_id
      where v.id = request_key and v.writer_id = session_user_id::text
        and v.status = 'requested' and w.status = 'restricted'
        and v.evidence_kind in ('government-id', 'document')
        and v.due_at > statement_timestamp()
    );
  end if;

  return not uploading
    and coalesce(roles ? 'admin', false)
    and not coalesce(roles ? 'writer', false)
    and exists (
      select 1 from auth.users u
      where u.id = session_user_id and u.email_confirmed_at is not null
        and u.raw_app_meta_data->'roles' ? 'admin'
        and not (u.raw_app_meta_data->'roles' ? 'writer')
        and u.raw_app_meta_data->'staff_portal_blocked' is distinct from 'true'::jsonb
        and (u.banned_until is null or u.banned_until <= statement_timestamp())
    )
    and exists (
      select 1 from public.writer_verification_evidence e
      join public.writer_verifications v on v.id = e.verification_id
      where v.id = request_key and e.document_path = object_name
        and v.status in ('submitted', 'cleared', 'blocked')
    );
end;
$$;
revoke all on function writerswave_private.can_access_verification_object(text, boolean) from public;

do $$
begin
  if to_regclass('storage.objects') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('writerswave-verification', 'writerswave-verification', false, 20971520,
      array['application/pdf', 'image/jpeg', 'image/png'])
    on conflict (id) do update set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

    grant execute on function writerswave_private.can_access_verification_object(text, boolean)
      to authenticated;
    create policy writerswave_verification_upload on storage.objects for insert to authenticated
      with check (
        bucket_id = 'writerswave-verification'
        and writerswave_private.can_access_verification_object(name, true)
      );
    create policy writerswave_verification_read on storage.objects for select to authenticated
      using (
        bucket_id = 'writerswave-verification'
        and writerswave_private.can_access_verification_object(name, false)
      );
  end if;
end;
$$;

-- Only the application server calls this function. It checks the completed
-- upload and records the evidence and status in one database transaction.
create function writerswave_private.record_verification_submission(
  request_id uuid, submitting_writer text, response_note text,
  file_name text, file_path text, file_type text
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  request public.writer_verifications%rowtype;
begin
  perform 1 from public.writer_profiles w
  where w.user_id = submitting_writer and w.status = 'restricted'
  for update;
  if not found then return 'unavailable'; end if;

  select v.* into request from public.writer_verifications v
  where v.id = request_id and v.writer_id = submitting_writer
  for update;
  if not found then return 'unavailable'; end if;
  if request.status = 'submitted' then return 'submitted'; end if;
  if request.status <> 'requested' then return 'unavailable'; end if;
  if request.due_at <= statement_timestamp() then return 'deadline-passed'; end if;

  if request.evidence_kind = 'written' then
    if coalesce(btrim(response_note), '') = '' then return 'note-required'; end if;
    file_name := null;
    file_path := null;
  else
    if file_name is null or file_path is null then return 'document-required'; end if;
    if not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'writerswave-verification' and o.name = file_path
        and o.name like request.id::text || '/%' and o.owner_id = submitting_writer
        and o.metadata->>'mimetype' = file_type
        and jsonb_typeof(o.metadata->'size') = 'number'
        and (o.metadata->'size') between '5'::jsonb and '20971520'::jsonb
    ) then
      return 'upload-incomplete';
    end if;
  end if;

  insert into public.writer_verification_evidence
    (verification_id, note, document_name, document_path)
  values (request.id, response_note, file_name, file_path);

  update public.writer_verifications
    set status = 'submitted', submitted_at = statement_timestamp()
    where id = request.id;
  return 'submitted';
end;
$$;
revoke all on function writerswave_private.record_verification_submission(uuid, text, text, text, text, text)
  from public;
