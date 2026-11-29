-- Personal IELTS AI access and quotas. Existing essay history is untouched.
-- Internal tables and privileged code are not exposed through the Data API.
create schema if not exists ielts_private;
revoke all on schema ielts_private from public,anon,authenticated;
grant usage on schema ielts_private to authenticated;

create table if not exists ielts_private.ai_allowed_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table ielts_private.ai_allowed_users enable row level security;
revoke all on ielts_private.ai_allowed_users from public,anon,authenticated;

-- This personal project has one existing verified owner. Do not automatically
-- grant AI spending privileges if this migration is reused in a multi-user app.
insert into ielts_private.ai_allowed_users(user_id)
select u.id from auth.users u
where u.email_confirmed_at is not null and u.is_anonymous is false
  and exists (select 1 from public.essay_records e where e.user_id=u.id)
  and (select count(*) from auth.users where email_confirmed_at is not null and is_anonymous is false)=1
on conflict(user_id) do nothing;

create table if not exists ielts_private.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null default (now() at time zone 'utc')::date,
  request_count integer not null default 0 check (request_count >= 0),
  minute_window timestamptz not null default date_trunc('minute',now()),
  minute_count integer not null default 0 check (minute_count >= 0),
  primary key (user_id,usage_date)
);
alter table ielts_private.ai_usage enable row level security;
revoke all on ielts_private.ai_usage from public,anon,authenticated;

create or replace function ielts_private.reserve_quota()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  today date := (now() at time zone 'utc')::date;
  current_minute timestamptz := date_trunc('minute',now());
  usage_row ielts_private.ai_usage%rowtype;
begin
  if caller is null then
    raise exception 'Authentication required' using errcode='28000';
  end if;
  if not exists (select 1 from ielts_private.ai_allowed_users where user_id=caller) then
    return jsonb_build_object('allowed',false,'reason','account');
  end if;
  insert into ielts_private.ai_usage(user_id,usage_date,minute_window)
  values(caller,today,current_minute)
  on conflict (user_id,usage_date) do nothing;
  select * into usage_row from ielts_private.ai_usage
    where user_id=caller and usage_date=today for update;
  if usage_row.request_count >= 30 then
    return jsonb_build_object('allowed',false,'reason','daily');
  end if;
  if usage_row.minute_window=current_minute and usage_row.minute_count>=4 then
    return jsonb_build_object('allowed',false,'reason','minute');
  end if;
  update ielts_private.ai_usage
    set request_count=request_count+1,
        minute_count=case when minute_window=current_minute then minute_count+1 else 1 end,
        minute_window=current_minute
    where user_id=caller and usage_date=today;
  return jsonb_build_object('allowed',true,'remaining',29-usage_row.request_count);
end;
$$;
revoke all on function ielts_private.reserve_quota() from public,anon;
grant execute on function ielts_private.reserve_quota() to authenticated;

-- The exposed RPC is an invoker; authorization is checked again by the private
-- implementation using the verified caller ID, never a caller-supplied ID.
create or replace function public.ielts_ai_reserve_quota()
returns jsonb
language sql
security invoker
set search_path = ''
as $$ select ielts_private.reserve_quota(); $$;
revoke all on function public.ielts_ai_reserve_quota() from public,anon;
grant execute on function public.ielts_ai_reserve_quota() to authenticated;
