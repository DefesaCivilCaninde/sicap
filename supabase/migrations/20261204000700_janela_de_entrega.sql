begin;

alter table public.drivers alter column color drop not null;

alter table public.deliveries
  add column window_end timestamptz,
  add constraint deliveries_valid_window check (window_end is null or window_end > scheduled_at),
  drop constraint deliveries_driver_id_scheduled_at_key;

create unique index deliveries_exact_schedule_unique
  on public.deliveries (driver_id, scheduled_at) where window_end is null;
create unique index deliveries_window_schedule_unique
  on public.deliveries (driver_id, community_id, scheduled_at) where window_end is not null;

create or replace function sicap_private.read_profile(community_key bigint, driver_key bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  community public.communities%rowtype;
  driver public.drivers%rowtype;
  entries jsonb;
  related jsonb;
  checked_at timestamptz := statement_timestamp();
begin

  if community_key is not null then
    select * into community from public.communities where id = community_key and status = 'active';
    if not found then return null; end if;
    select coalesce(jsonb_agg(jsonb_build_object('driver', d.driver_id, 'community', d.community_id,
      'scheduled_at', d.scheduled_at, 'window_end', d.window_end) order by d.scheduled_at), '[]'::jsonb)
    into entries from public.deliveries d where d.community_id = community.id and coalesce(d.window_end, d.scheduled_at) >= checked_at;
    select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'phone', p.phone,
      'plate', p.plate, 'color', p.color) order by p.name), '[]'::jsonb)
    into related from public.drivers p
    where exists (select 1 from public.driver_communities dc where dc.driver_id = p.id and dc.community_id = community.id)
       or exists (select 1 from public.deliveries d where d.driver_id = p.id and d.community_id = community.id and coalesce(d.window_end, d.scheduled_at) >= checked_at);
    return jsonb_build_object('role', 'pointer', 'id', community.id, 'name', community.contact_name,
      'communities', jsonb_build_array(jsonb_build_object('id', community.id, 'name', community.name,
      'contact_name', community.contact_name, 'gcda_number', community.gcda_number)), 'drivers', related, 'deliveries', entries);
  end if;

  select * into driver from public.drivers where id = driver_key;
  if not found then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('driver', d.driver_id, 'community', d.community_id,
    'scheduled_at', d.scheduled_at, 'window_end', d.window_end) order by d.scheduled_at), '[]'::jsonb)
  into entries from public.deliveries d join public.communities c on c.id = d.community_id
  where d.driver_id = driver.id and c.status = 'active' and coalesce(d.window_end, d.scheduled_at) >= checked_at;
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'contact_name', c.contact_name,
    'gcda_number', c.gcda_number, 'assigned', dc.community_id is not null) order by c.name), '[]'::jsonb)
  into related from public.communities c
  left join public.driver_communities dc on dc.driver_id = driver.id and dc.community_id = c.id
  where c.status = 'active' and (dc.community_id is not null or exists (
    select 1 from public.deliveries d where d.driver_id = driver.id and d.community_id = c.id and coalesce(d.window_end, d.scheduled_at) >= checked_at
  ));
  return jsonb_build_object('role', 'driver', 'id', driver.id, 'name', driver.name, 'communities', related,
    'drivers', jsonb_build_array(jsonb_build_object('id', driver.id, 'name', driver.name,
    'plate', driver.plate, 'color', driver.color)), 'deliveries', entries);
end;
$$;

commit;
