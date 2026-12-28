begin;

-- Keep the backfill and trigger installation atomic with respect to report writes.
lock table public.civic_reports, public.civic_updates in share row exclusive mode;

create table public.civic_report_activity (
  id bigint generated always as identity primary key,
  tracking_id text not null references public.civic_reports on delete cascade,
  city_code text not null references public.civic_cities,
  kind text not null check (kind in ('received', 'assigned', 'progress')),
  actor_id uuid references auth.users on delete set null,
  status text not null check (status in ('Reported', 'In Progress', 'Resolved')),
  note text,
  department text,
  happened_at timestamptz not null default now(),
  notify boolean not null default true
);
create index civic_report_activity_report on public.civic_report_activity (tracking_id);
create index civic_report_activity_notifiable on public.civic_report_activity (id) where notify;

create table public.civic_report_activity_reads (
  owner_id uuid not null references public.civic_owners (user_id) on delete cascade,
  activity_id bigint not null references public.civic_report_activity on delete cascade,
  primary key (owner_id, activity_id)
);
create index civic_report_activity_reads_event on public.civic_report_activity_reads (activity_id);

alter table public.civic_report_activity enable row level security;
alter table public.civic_report_activity_reads enable row level security;
revoke all on public.civic_report_activity, public.civic_report_activity_reads from public, anon, authenticated, service_role;
revoke all on sequence public.civic_report_activity_id_seq from public, anon, authenticated, service_role;

insert into public.civic_report_activity (tracking_id, city_code, kind, actor_id, status, note, happened_at, notify)
select tracking_id, city_code, kind, actor_id, status, note, happened_at, false
from (
  select r.tracking_id, r.city_code, 'received' as kind, null::uuid as actor_id,
    'Reported' as status, null::text as note, r.created_at as happened_at, 0::bigint as update_id
  from public.civic_reports r
  union all
  select u.tracking_id, r.city_code, 'progress', u.author_id, u.status, u.note, u.created_at, u.id
  from public.civic_updates u join public.civic_reports r using (tracking_id)
) history
order by happened_at, update_id, tracking_id;

create function public.civic_record_report_received()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.civic_report_activity (tracking_id, city_code, kind, status, happened_at)
  values (new.tracking_id, new.city_code, 'received', new.status, new.created_at);
  return new;
end;
$$;

create function public.civic_record_report_progress()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.civic_report_activity (tracking_id, city_code, kind, actor_id, status, note, happened_at)
  select new.tracking_id, report.city_code, 'progress', new.author_id, new.status, new.note, new.created_at
  from public.civic_reports report where report.tracking_id = new.tracking_id;
  return new;
end;
$$;

create trigger civic_report_received after insert on public.civic_reports
for each row execute function public.civic_record_report_received();

create trigger civic_report_progress after insert on public.civic_updates
for each row execute function public.civic_record_report_progress();

create or replace function public.civic_assign_report(
  p_tracking_id text, p_actor uuid, p_department text, p_staff_id uuid
)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  current_report public.civic_reports%rowtype;
begin
  select report.* into current_report
  from public.civic_reports as report
  where report.tracking_id = p_tracking_id and exists (
    select 1 from public.civic_admin_cities as membership
    where membership.user_id = p_actor and membership.city_code = report.city_code
  )
  for update;
  if not found then return false; end if;

  if (current_report.department, current_report.staff_id) is distinct from (p_department, p_staff_id) then
    update public.civic_reports set department = p_department, staff_id = p_staff_id
    where tracking_id = p_tracking_id;
    insert into public.civic_report_activity (tracking_id, city_code, kind, actor_id, status, department)
    values (p_tracking_id, current_report.city_code, 'assigned', p_actor, current_report.status, p_department);
  end if;
  return true;
end;
$$;

create function public.civic_owner_monitor(p_actor uuid, p_before bigint, p_unread_only boolean)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  result jsonb;
begin
  if not public.civic_is_owner(p_actor) then
    raise exception 'Owner account required' using errcode = '42501';
  end if;

  with page as (
    select e.id, e.tracking_id, e.city_code, c.name as city, e.kind, u.email as admin,
      e.status, e.note, e.department, e.happened_at, (e.notify and seen.activity_id is null) as unread
    from public.civic_report_activity e
    join public.civic_cities c on c.code = e.city_code
    left join auth.users u on u.id = e.actor_id
    left join public.civic_report_activity_reads seen on seen.activity_id = e.id and seen.owner_id = p_actor
    where (p_before is null or e.id < p_before)
      and (not p_unread_only or (e.notify and seen.activity_id is null))
    order by e.id desc limit 25
  ), visible as (
    select * from page order by id desc limit 24
  )
  select jsonb_build_object(
    'events', coalesce((select jsonb_agg(to_jsonb(v) || jsonb_build_object('id', v.id::text) order by v.id desc) from visible v), '[]'::jsonb),
    'nextBefore', case when (select count(*) from page) > 24 then (select min(id)::text from visible) end,
    'unreadCount', (select count(*) from public.civic_report_activity e where e.notify and not exists (
      select 1 from public.civic_report_activity_reads seen where seen.owner_id = p_actor and seen.activity_id = e.id
    )),
    'counts', coalesce((select jsonb_agg(to_jsonb(summary)) from (
      select totals.*, cities.name as city from public.civic_report_counts() totals
      join public.civic_cities cities on cities.code = totals.city_code
    ) summary), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;

create function public.civic_owner_mark_activity_read(p_actor uuid, p_ids bigint[])
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.civic_is_owner(p_actor) then
    raise exception 'Owner account required' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_ids), 0) not between 1 and 24 then
    raise exception 'Select one to 24 notifications' using errcode = '22023';
  end if;
  insert into public.civic_report_activity_reads (owner_id, activity_id)
  select p_actor, id from public.civic_report_activity where notify and id = any(p_ids)
  on conflict do nothing;
end;
$$;

revoke execute on function public.civic_record_report_received(), public.civic_record_report_progress(),
  public.civic_assign_report(text, uuid, text, uuid),
  public.civic_owner_monitor(uuid, bigint, boolean), public.civic_owner_mark_activity_read(uuid, bigint[])
  from public, anon, authenticated, service_role;
grant execute on function public.civic_assign_report(text, uuid, text, uuid),
  public.civic_owner_monitor(uuid, bigint, boolean), public.civic_owner_mark_activity_read(uuid, bigint[])
  to service_role;

notify pgrst, 'reload schema';

commit;
