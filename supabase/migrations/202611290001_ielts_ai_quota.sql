-- IELTS AI quotas only. Existing essay_records and PTE history are untouched.
create table if not exists public.ielts_ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null default (now() at time zone 'utc')::date,
  request_count integer not null default 0 check (request_count >= 0),
  minute_window timestamptz not null default date_trunc('minute',now()),
  minute_count integer not null default 0 check (minute_count >= 0),
  primary key (user_id,usage_date)
);
alter table public.ielts_ai_usage enable row level security;
revoke all on public.ielts_ai_usage from anon,authenticated;

create or replace function public.ielts_ai_reserve_quota()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  today date := (now() at time zone 'utc')::date;
  current_minute timestamptz := date_trunc('minute',now());
  usage_row public.ielts_ai_usage%rowtype;
begin
  if caller is null then
    raise exception 'Authentication required' using errcode='28000';
  end if;
  insert into public.ielts_ai_usage(user_id,usage_date,minute_window)
  values(caller,today,current_minute)
  on conflict (user_id,usage_date) do nothing;
  select * into usage_row from public.ielts_ai_usage
    where user_id=caller and usage_date=today for update;
  if usage_row.request_count >= 30 then
    return jsonb_build_object('allowed',false,'reason','daily');
  end if;
  if usage_row.minute_window=current_minute and usage_row.minute_count>=4 then
    return jsonb_build_object('allowed',false,'reason','minute');
  end if;
  update public.ielts_ai_usage
    set request_count=request_count+1,
        minute_count=case when minute_window=current_minute then minute_count+1 else 1 end,
        minute_window=current_minute
    where user_id=caller and usage_date=today;
  return jsonb_build_object('allowed',true,'remaining',29-usage_row.request_count);
end;
$$;
revoke all on function public.ielts_ai_reserve_quota() from public,anon;
grant execute on function public.ielts_ai_reserve_quota() to authenticated;
