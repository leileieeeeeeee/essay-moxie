-- Lexi · Supabase SQL Editor 中一次性运行。只创建 Lexi 专用对象。
-- 若同名表已存在，整个事务会停止，保留旧数据和权限。
begin;

create table public.lexi_progress_v1 (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  payload jsonb not null,
  constraint lexi_v1_size check (octet_length(payload::text) <= 4194304),
  constraint lexi_v1_format check ((
    jsonb_typeof(payload) = 'object'
    and payload ->> 'format' = 'lexi-backup-v1'
    and payload ->> 'date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and jsonb_typeof(payload -> 'state') = 'object'
    and payload #> '{state,version}' = '1'::jsonb
  ) is true)
);

alter table public.lexi_progress_v1 enable row level security;
revoke all on public.lexi_progress_v1 from public, anon, authenticated;
grant select, insert, update on public.lexi_progress_v1 to authenticated;

create policy lexi_v1_read on public.lexi_progress_v1
  for select to authenticated
  using (user_id = (select auth.uid())
         and (select auth.jwt() ->> 'is_anonymous') = 'false');

create policy lexi_v1_create on public.lexi_progress_v1
  for insert to authenticated
  with check (user_id = (select auth.uid())
              and (select auth.jwt() ->> 'is_anonymous') = 'false');

create policy lexi_v1_write on public.lexi_progress_v1
  for update to authenticated
  using (user_id = (select auth.uid())
         and (select auth.jwt() ->> 'is_anonymous') = 'false')
  with check (user_id = (select auth.uid())
              and (select auth.jwt() ->> 'is_anonymous') = 'false');

-- 客户端更新时同时筛选 user_id 和当前 revision。并发更新只允许一个成功。
create function public.lexi_v1_stamp()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.revision is distinct from 1 then
      raise exception 'Lexi needs revision 1 on insert' using errcode = '23514';
    end if;
  elsif new.user_id is distinct from old.user_id
     or new.revision is distinct from old.revision + 1 then
    raise exception 'Lexi needs the same user and the next revision' using errcode = '23514';
  end if;
  new.updated_at := statement_timestamp();
  return new;
end;
$$;

revoke all on function public.lexi_v1_stamp() from public, anon, authenticated;
create trigger lexi_v1_before_write
  before insert or update on public.lexi_progress_v1
  for each row execute function public.lexi_v1_stamp();

notify pgrst, 'reload schema';
commit;
