begin;

create table public.civic_cities (
  code text primary key,
  name text not null unique
);

create table public.civic_categories (name text primary key);
create table public.civic_departments (name text primary key);

insert into public.civic_cities (code, name) values
  ('ISB', 'Islamabad'), ('KHI', 'Karachi'), ('LHE', 'Lahore'),
  ('PEW', 'Peshawar'), ('UET', 'Quetta'), ('RWP', 'Rawalpindi');
insert into public.civic_categories (name) values
  ('Roads & streets'), ('Waste & sanitation'), ('Street lighting'), ('Water supply'), ('Other');
insert into public.civic_departments (name) values
  ('Road Maintenance'), ('Waste Management'), ('Street Lighting'), ('Water Services'), ('Public Works');

create table public.civic_staff (
  id uuid primary key default gen_random_uuid(),
  city_code text not null references public.civic_cities,
  department text not null references public.civic_departments,
  name text not null check (length(btrim(name)) between 1 and 100),
  unique (city_code, department, id)
);

create table public.civic_admin_cities (
  user_id uuid not null references auth.users on delete cascade,
  city_code text not null references public.civic_cities,
  primary key (user_id, city_code)
);

create table public.civic_reports (
  tracking_id text primary key check (tracking_id ~ '^PK-[A-Z]{3}-[0-9]{4}-[A-F0-9]{30}$'),
  owner_id uuid references auth.users on delete set null,
  city_code text not null references public.civic_cities,
  category text not null references public.civic_categories,
  location text not null check (length(btrim(location)) between 1 and 140),
  description text not null check (length(btrim(description)) between 1 and 1500),
  photo_path text not null unique,
  status text not null default 'Reported' check (status in ('Reported', 'In Progress', 'Resolved')),
  department text references public.civic_departments,
  staff_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (staff_id is null or department is not null),
  foreign key (city_code, department, staff_id)
    references public.civic_staff (city_code, department, id)
);
create index civic_reports_city_created on public.civic_reports (city_code, created_at desc);
create index civic_reports_owner_created on public.civic_reports (owner_id, created_at desc) where owner_id is not null;

create table public.civic_updates (
  id bigint generated always as identity primary key,
  tracking_id text not null references public.civic_reports on delete cascade,
  author_id uuid references auth.users on delete set null,
  status text not null check (status in ('Reported', 'In Progress', 'Resolved')),
  note text not null check (length(btrim(note)) between 1 and 600),
  created_at timestamptz not null default now()
);
create index civic_updates_report_order on public.civic_updates (tracking_id, id desc);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('civic-complaint-photos', 'civic-complaint-photos', false, 4194304, array['image/jpeg']);

alter table public.civic_cities enable row level security;
alter table public.civic_categories enable row level security;
alter table public.civic_departments enable row level security;
alter table public.civic_staff enable row level security;
alter table public.civic_admin_cities enable row level security;
alter table public.civic_reports enable row level security;
alter table public.civic_updates enable row level security;

revoke all on table public.civic_cities, public.civic_categories, public.civic_departments,
  public.civic_staff, public.civic_admin_cities, public.civic_reports, public.civic_updates
  from public, anon, authenticated;
grant select on table public.civic_cities, public.civic_categories, public.civic_departments,
  public.civic_staff, public.civic_admin_cities, public.civic_reports, public.civic_updates to service_role;
grant insert, update on table public.civic_reports to service_role;
grant insert on table public.civic_updates to service_role;
revoke all on sequence public.civic_updates_id_seq from public, anon, authenticated;
grant usage on sequence public.civic_updates_id_seq to service_role;

create function public.civic_publish_update(
  p_tracking_id text, p_actor uuid, p_status text, p_note text
)
returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare
  changed_at timestamptz := now();
begin
  update public.civic_reports as report
  set status = p_status, updated_at = changed_at
  where report.tracking_id = p_tracking_id and exists (
    select 1 from public.civic_admin_cities as membership
    where membership.user_id = p_actor and membership.city_code = report.city_code
  );
  if not found then return false; end if;
  insert into public.civic_updates (tracking_id, author_id, status, note, created_at)
    values (p_tracking_id, p_actor, p_status, btrim(p_note), changed_at);
  return true;
end;
$$;

create function public.civic_assign_report(
  p_tracking_id text, p_actor uuid, p_department text, p_staff_id uuid
)
returns boolean
language plpgsql security invoker set search_path = ''
as $$
begin
  update public.civic_reports as report
  set department = p_department, staff_id = p_staff_id
  where report.tracking_id = p_tracking_id and exists (
    select 1 from public.civic_admin_cities as membership
    where membership.user_id = p_actor and membership.city_code = report.city_code
  );
  return found;
end;
$$;

create function public.civic_report_counts()
returns table (city_code text, status text, total bigint)
language sql stable security invoker set search_path = ''
as $$
  select report.city_code, report.status, count(*)
  from public.civic_reports as report
  group by report.city_code, report.status;
$$;

revoke execute on function public.civic_publish_update(text, uuid, text, text),
  public.civic_assign_report(text, uuid, text, uuid), public.civic_report_counts()
  from public, anon, authenticated;
grant execute on function public.civic_publish_update(text, uuid, text, text),
  public.civic_assign_report(text, uuid, text, uuid), public.civic_report_counts() to service_role;

commit;
