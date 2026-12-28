begin;

alter table public.civic_reports
  add column latitude double precision,
  add column longitude double precision,
  add constraint civic_report_pin_coordinates check (
    (latitude is null and longitude is null) or
    (latitude is not null and longitude is not null and
      latitude between -85.051128 and 85.051128 and longitude between -180 and 180)
  );

create index civic_reports_city_tracking on public.civic_reports (city_code, tracking_id);

create function public.civic_admin_map_reports(p_actor uuid, p_city text, p_after text)
returns table (
  tracking_id text, city_code text, category text, status text, location text,
  latitude double precision, longitude double precision
)
language sql stable security invoker set search_path = ''
as $$
  select r.tracking_id, r.city_code, r.category, r.status, r.location, r.latitude, r.longitude
  from public.civic_reports r
  where r.city_code = p_city and (p_after is null or r.tracking_id > p_after)
    and exists (
      select 1 from public.civic_admin_cities m where m.city_code = r.city_code and m.user_id = p_actor
    )
  order by r.tracking_id
  limit 201;
$$;

create function public.civic_set_report_pin(
  p_tracking_id text, p_actor uuid, p_latitude double precision, p_longitude double precision
)
returns boolean
language plpgsql security invoker set search_path = ''
as $$
begin
  update public.civic_reports r
  set latitude = p_latitude, longitude = p_longitude
  where r.tracking_id = p_tracking_id and exists (
    select 1 from public.civic_admin_cities m where m.city_code = r.city_code and m.user_id = p_actor
  );
  return found;
end;
$$;

revoke execute on function public.civic_admin_map_reports(uuid, text, text),
  public.civic_set_report_pin(text, uuid, double precision, double precision)
  from public, anon, authenticated;
grant execute on function public.civic_admin_map_reports(uuid, text, text),
  public.civic_set_report_pin(text, uuid, double precision, double precision) to service_role;

notify pgrst, 'reload schema';

commit;
