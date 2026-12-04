begin;

create function sicap_private.read_profile(community_key bigint, driver_key bigint)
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
      'scheduled_at', d.scheduled_at) order by d.scheduled_at), '[]'::jsonb)
    into entries from public.deliveries d where d.community_id = community.id and d.scheduled_at >= checked_at;
    select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'phone', p.phone,
      'plate', p.plate, 'color', p.color) order by p.name), '[]'::jsonb)
    into related from public.drivers p
    where exists (select 1 from public.driver_communities dc where dc.driver_id = p.id and dc.community_id = community.id)
       or exists (select 1 from public.deliveries d where d.driver_id = p.id and d.community_id = community.id and d.scheduled_at >= checked_at);
    return jsonb_build_object('role', 'pointer', 'id', community.id, 'name', community.contact_name,
      'communities', jsonb_build_array(jsonb_build_object('id', community.id, 'name', community.name,
      'contact_name', community.contact_name, 'gcda_number', community.gcda_number)), 'drivers', related, 'deliveries', entries);
  end if;

  select * into driver from public.drivers where id = driver_key;
  if not found then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('driver', d.driver_id, 'community', d.community_id,
    'scheduled_at', d.scheduled_at) order by d.scheduled_at), '[]'::jsonb)
  into entries from public.deliveries d join public.communities c on c.id = d.community_id
  where d.driver_id = driver.id and c.status = 'active' and d.scheduled_at >= checked_at;
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'contact_name', c.contact_name,
    'gcda_number', c.gcda_number, 'assigned', dc.community_id is not null) order by c.name), '[]'::jsonb)
  into related from public.communities c
  left join public.driver_communities dc on dc.driver_id = driver.id and dc.community_id = c.id
  where c.status = 'active' and (dc.community_id is not null or exists (
    select 1 from public.deliveries d where d.driver_id = driver.id and d.community_id = c.id and d.scheduled_at >= checked_at
  ));
  return jsonb_build_object('role', 'driver', 'id', driver.id, 'name', driver.name, 'communities', related,
    'drivers', jsonb_build_array(jsonb_build_object('id', driver.id, 'name', driver.name,
    'plate', driver.plate, 'color', driver.color)), 'deliveries', entries);
end;
$$;

revoke execute on function sicap_private.read_profile(bigint, bigint) from public, anon, authenticated;

create or replace function public.read_sicap_profile()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select sicap_private.read_profile(community_id, driver_id)
  from sicap_private.profile_accounts
  where user_id = auth.uid();
$$;

create function public.read_sicap_by_registration(
  profile text, identifier text, vehicle_plate text, passcode text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  target_id bigint;
  stored_hash text;
  first_name text;
begin
  if auth.uid() is null
     or (auth.jwt() -> 'app_metadata' ->> 'sicap_role') is distinct from 'consultation_gateway' then
    raise exception 'Acesso restrito ao serviço de consulta.' using errcode = '42501';
  end if;

  if profile = 'pointer' and identifier ~ '^[0-9]{6}$' and passcode ~ '^[0-9]{6}$' then
    select c.id, p.password_hash into target_id, stored_hash
    from public.communities c
    join sicap_private.pointer_credentials p on p.community_id = c.id
    where c.card_suffix = identifier and c.status = 'active';
    if target_id is null or extensions.crypt(passcode, stored_hash) is distinct from stored_hash then
      return null;
    end if;
    return sicap_private.read_profile(target_id, null);
  elsif profile = 'driver' and identifier ~ '^[1-9][0-9]{9,10}$'
      and vehicle_plate ~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$'
      and length(btrim(passcode)) between 1 and 100 then
    select d.id, substring(btrim(d.name) from '^[^[:space:]]+') into target_id, first_name
    from public.drivers d where d.phone = identifier and d.plate = vehicle_plate;
    if target_id is null or lower(normalize(btrim(passcode), NFC)) is distinct from lower(normalize(first_name, NFC)) then
      return null;
    end if;
    return sicap_private.read_profile(null, target_id);
  end if;
  return null;
end;
$$;

revoke execute on function public.read_sicap_by_registration(text, text, text, text) from public, anon;
grant execute on function public.read_sicap_by_registration(text, text, text, text) to authenticated;

commit;
