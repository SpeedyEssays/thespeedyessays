create table public.writer_assessments (
  writer_id text primary key references public.writer_profiles(user_id) on delete cascade,
  quiz_started_at timestamptz not null,
  quiz_submitted_at timestamptz,
  score integer,
  essay_prompt text,
  essay_started_at timestamptz,
  essay text,
  essay_submitted_at timestamptz,
  declined_at timestamptz,
  approval_email_queued_at timestamptz,
  constraint writer_assessments_quiz_valid check (
    (quiz_submitted_at is null and score is null)
    or (quiz_submitted_at is not null and score is not null and score between 0 and 20
      and quiz_submitted_at >= quiz_started_at
      and quiz_submitted_at < quiz_started_at + interval '10 minutes')
  ),
  constraint writer_assessments_essay_start_valid check (
    (essay_started_at is null and essay_prompt is null)
    or (essay_started_at is not null and essay_prompt is not null
      and quiz_submitted_at is not null and essay_started_at >= quiz_submitted_at)
  ),
  constraint writer_assessments_essay_submission_valid check (
    (essay_submitted_at is null and essay is null)
    or (essay_submitted_at is not null and essay is not null
      and essay_started_at is not null and essay_submitted_at >= essay_started_at
      and essay_submitted_at < essay_started_at + interval '30 minutes')
  ),
  constraint writer_assessments_review_valid check (
    (declined_at is null or essay_submitted_at is not null)
    and (approval_email_queued_at is null or (essay_submitted_at is not null and declined_at is null))
  )
);

alter table public.writer_assessments enable row level security;
revoke all on public.writer_assessments from public;
do $$
declare api_role text;
begin
  for api_role in select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role') loop
    execute format('revoke all on public.writer_assessments from %I', api_role);
  end loop;
end
$$;

-- Enforce the assessment requirement on pending applications during Worker rollouts.
create function writerswave_private.require_submitted_assessment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.writer_assessments
    where writer_id = new.user_id and essay_submitted_at is not null and declined_at is null
  ) then
    raise exception 'This writer must submit their assessment before approval.';
  end if;
  return new;
end;
$$;
revoke all on function writerswave_private.require_submitted_assessment() from public;
create trigger writerswave_assessment_before_approval
  before update of status on public.writer_profiles
  for each row
  when (old.status = 'pending' and new.status = 'active')
  execute function writerswave_private.require_submitted_assessment();
