begin;

alter table public.civic_cities
  add column active boolean not null default true,
  add constraint civic_city_code_shape check (code ~ '^[A-Z]{3}$'),
  add constraint civic_city_name_length check (length(btrim(name)) between 1 and 80);
create unique index civic_city_name_lower on public.civic_cities (lower(btrim(name)));

alter table public.civic_categories
  add column display_name text,
  add column active boolean not null default true;
update public.civic_categories set display_name = name;
alter table public.civic_categories
  alter column display_name set not null,
  add constraint civic_category_label_length check (length(btrim(display_name)) between 1 and 80);
create unique index civic_category_label_lower on public.civic_categories (lower(btrim(display_name)));

create table public.civic_owners (
  user_id uuid primary key references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
create table public.civic_owner_audit (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users on delete set null,
  action text not null,
  details jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.civic_owners enable row level security;
alter table public.civic_owner_audit enable row level security;
revoke all on table public.civic_owners, public.civic_owner_audit from public, anon, authenticated, service_role;
revoke all on sequence public.civic_owner_audit_id_seq from public, anon, authenticated, service_role;

create function public.civic_is_owner(p_actor uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.civic_owners o join auth.users u on u.id = o.user_id
    where o.user_id = p_actor and u.email_confirmed_at is not null
  );
$$;

create function public.civic_owner_overview(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.civic_is_owner(p_actor) then
    raise exception 'Owner access is required.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'memberships', (
      select coalesce(jsonb_agg(to_jsonb(m) order by m.city_code, m.email), '[]'::jsonb)
      from (select a.city_code, u.email
        from public.civic_admin_cities a join auth.users u on u.id = a.user_id
        where u.email is not null) m
    ),
    'audit', (
      select coalesce(jsonb_agg(to_jsonb(a) order by a.id desc), '[]'::jsonb)
      from (select id, action, details, created_at
        from public.civic_owner_audit order by id desc limit 24) a
    )
  );
end;
$$;

create function public.civic_owner_set_admin(p_actor uuid, p_email text, p_city text, p_grant boolean)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  target_id uuid;
  confirmed boolean;
  city_active boolean;
  changed integer;
begin
  if not public.civic_is_owner(p_actor) then
    raise exception 'Owner access is required.' using errcode = '42501';
  end if;
  select active into city_active from public.civic_cities where code = p_city for share;
  if not found then return 'unknown_city'; end if;
  if p_grant and not city_active then return 'inactive_city'; end if;

  select u.id, u.email_confirmed_at is not null into target_id, confirmed from auth.users u
    where lower(u.email) = lower(btrim(p_email)) for share;
  if not found then return 'unknown_account'; end if;
  if p_grant and not confirmed then return 'unverified_account'; end if;

  if p_grant then
    insert into public.civic_admin_cities (user_id, city_code) values (target_id, p_city)
      on conflict (user_id, city_code) do nothing;
  else
    delete from public.civic_admin_cities where user_id = target_id and city_code = p_city;
  end if;
  get diagnostics changed = row_count;
  if changed = 0 then return 'unchanged'; end if;

  insert into public.civic_owner_audit (actor_id, action, details)
    values (p_actor, case when p_grant then 'admin_granted' else 'admin_revoked' end,
      jsonb_build_object('email', lower(btrim(p_email)), 'cityCode', p_city));
  return 'changed';
end;
$$;

create function public.civic_owner_save_city(p_actor uuid, p_code text, p_name text, p_active boolean, p_create boolean)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if not public.civic_is_owner(p_actor) then
    raise exception 'Owner access is required.' using errcode = '42501';
  end if;
  if p_create then
    insert into public.civic_cities (code, name, active) values (p_code, btrim(p_name), p_active);
  else
    update public.civic_cities set name = btrim(p_name), active = p_active
      where code = p_code and (name, active) is distinct from (btrim(p_name), p_active);
    if not found then
      if not exists (select 1 from public.civic_cities where code = p_code) then
        raise exception 'City not found.' using errcode = 'P0002';
      end if;
      return false;
    end if;
  end if;
  insert into public.civic_owner_audit (actor_id, action, details)
    values (p_actor, case when p_create then 'city_added' else 'city_updated' end,
      jsonb_build_object('cityCode', p_code, 'name', btrim(p_name), 'active', p_active));
  return true;
end;
$$;

create function public.civic_owner_save_category(p_actor uuid, p_id text, p_name text, p_active boolean)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  category_id text := p_id;
begin
  if not public.civic_is_owner(p_actor) then
    raise exception 'Owner access is required.' using errcode = '42501';
  end if;
  if p_id is null then
    category_id := 'category-' || gen_random_uuid()::text;
    insert into public.civic_categories (name, display_name, active)
      values (category_id, btrim(p_name), p_active);
  else
    update public.civic_categories set display_name = btrim(p_name), active = p_active
      where name = p_id and (display_name, active) is distinct from (btrim(p_name), p_active);
    if not found then
      if not exists (select 1 from public.civic_categories where name = p_id) then
        raise exception 'Category not found.' using errcode = 'P0002';
      end if;
      return false;
    end if;
  end if;
  insert into public.civic_owner_audit (actor_id, action, details)
    values (p_actor, case when p_id is null then 'category_added' else 'category_updated' end,
      jsonb_build_object('categoryId', category_id, 'name', btrim(p_name), 'active', p_active));
  return true;
end;
$$;

create function public.civic_check_report_catalog()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  perform 1 from public.civic_cities where code = new.city_code and active for share;
  if not found then raise exception 'The city no longer accepts new reports.' using errcode = '23514'; end if;
  perform 1 from public.civic_categories where name = new.category and active for share;
  if not found then raise exception 'The category no longer accepts new reports.' using errcode = '23514'; end if;
  return new;
end;
$$;
-- Row locks serialize new reports with a concurrent catalog deactivation.
-- The server already holds SELECT on these tables. PostgreSQL also requires UPDATE
-- privilege for a row-locking SELECT, so the trigger uses the migration owner's rights.
alter function public.civic_check_report_catalog() security definer;
create trigger civic_report_catalog_before_insert before insert on public.civic_reports
  for each row execute function public.civic_check_report_catalog();

revoke execute on function public.civic_is_owner(uuid), public.civic_owner_overview(uuid),
  public.civic_owner_set_admin(uuid,text,text,boolean), public.civic_owner_save_city(uuid,text,text,boolean,boolean),
  public.civic_owner_save_category(uuid,text,text,boolean), public.civic_check_report_catalog()
  from public, anon, authenticated;
grant execute on function public.civic_is_owner(uuid), public.civic_owner_overview(uuid),
  public.civic_owner_set_admin(uuid,text,text,boolean), public.civic_owner_save_city(uuid,text,text,boolean,boolean),
  public.civic_owner_save_category(uuid,text,text,boolean) to service_role;

commit;
