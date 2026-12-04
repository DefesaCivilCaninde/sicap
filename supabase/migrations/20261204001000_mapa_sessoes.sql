begin;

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
      'contact_name', community.contact_name, 'gcda_number', community.gcda_number, 'population', community.population, 'latitude', community.latitude, 'longitude', community.longitude)), 'drivers', related, 'deliveries', entries);
  end if;

  select * into driver from public.drivers where id = driver_key;
  if not found then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('driver', d.driver_id, 'community', d.community_id,
    'scheduled_at', d.scheduled_at, 'window_end', d.window_end) order by d.scheduled_at), '[]'::jsonb)
  into entries from public.deliveries d join public.communities c on c.id = d.community_id
  where d.driver_id = driver.id and c.status = 'active' and coalesce(d.window_end, d.scheduled_at) >= checked_at;
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'contact_name', c.contact_name,
    'gcda_number', c.gcda_number, 'assigned', dc.community_id is not null, 'latitude', c.latitude, 'longitude', c.longitude) order by c.name), '[]'::jsonb)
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

create table sicap_private.driver_sessions (
  token_hash bytea primary key,
  driver_id bigint not null references public.drivers on delete cascade,
  account_fingerprint bytea not null,
  expires_at timestamptz not null
);

alter table sicap_private.driver_sessions enable row level security;
revoke all on table sicap_private.driver_sessions from public, anon, authenticated;
create index driver_sessions_expiry_idx on sicap_private.driver_sessions (expires_at);

create function public.sicap_driver_session(
  action text, session_token text, identifier text default null,
  vehicle_plate text default null, passcode text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  token_key bytea;
  account_id bigint;
  driver_profile jsonb;
begin
  if auth.uid() is null
     or (auth.jwt() -> 'app_metadata' ->> 'sicap_role') is distinct from 'consultation_gateway' then
    raise exception 'Acesso restrito ao serviço de consulta.' using errcode = '42501';
  end if;
  if session_token is null or session_token !~ '^[0-9a-f]{64}$' then return null; end if;

  token_key := extensions.digest(session_token, 'sha256');
  if action = 'login' then
    driver_profile := public.read_sicap_by_registration('driver', identifier, vehicle_plate, passcode);
    if driver_profile is null then return null; end if;
    delete from sicap_private.driver_sessions where expires_at <= statement_timestamp();
    insert into sicap_private.driver_sessions (token_hash, driver_id, account_fingerprint, expires_at)
    select token_key, d.id, extensions.digest(jsonb_build_array(d.name,d.phone,d.plate)::text,'sha256'),
           statement_timestamp() + interval '30 days'
    from public.drivers d where d.id = (driver_profile->>'id')::bigint;
    return driver_profile;
  elsif action = 'resume' then
    select d.id into account_id from sicap_private.driver_sessions s
    join public.drivers d on d.id = s.driver_id
    where s.token_hash = token_key and s.expires_at > statement_timestamp()
      and s.account_fingerprint = extensions.digest(jsonb_build_array(d.name,d.phone,d.plate)::text,'sha256');
    if account_id is not null then return sicap_private.read_profile(null, account_id); end if;
  elsif action = 'logout' then
    delete from sicap_private.driver_sessions where token_hash = token_key;
  end if;

  return null;
end;
$$;

revoke execute on function public.sicap_driver_session(text,text,text,text,text) from public, anon;
grant execute on function public.sicap_driver_session(text,text,text,text,text) to authenticated;

commit;
