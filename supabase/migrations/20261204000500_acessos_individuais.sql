begin;

do $$
begin
  if to_regprocedure('public.consult_sicap(text,text,text,text)') is not null then
    execute 'revoke execute on function public.consult_sicap(text,text,text,text) from public, anon, authenticated';
  end if;
end;
$$;

create table sicap_private.profile_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  community_id bigint unique references public.communities(id) on delete cascade,
  driver_id bigint unique references public.drivers(id) on delete cascade,
  check ((community_id is null) <> (driver_id is null))
);

alter table sicap_private.profile_accounts enable row level security;
revoke all on sicap_private.profile_accounts from public, anon, authenticated;

create function public.link_sicap_profile(profile text, target_id bigint, account_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  account_id uuid;
begin
  if auth.uid() is null or (auth.jwt() -> 'app_metadata' ->> 'sicap_role') is distinct from 'admin' then
    raise exception 'Acesso administrativo necessário.' using errcode = '42501';
  end if;

  select id into account_id from auth.users
  where lower(email) = lower(btrim(account_email))
    and (raw_app_meta_data ->> 'sicap_role') is distinct from 'admin';
  if account_id is null then
    raise exception 'Cadastre a conta no Supabase Auth antes de vinculá-la.' using errcode = 'P0002';
  end if;

  case profile
    when 'pointer' then
      insert into sicap_private.profile_accounts (user_id, community_id)
      values (account_id, target_id)
      on conflict (community_id) do update set user_id = excluded.user_id;
    when 'driver' then
      insert into sicap_private.profile_accounts (user_id, driver_id)
      values (account_id, target_id)
      on conflict (driver_id) do update set user_id = excluded.user_id;
    else
      raise exception 'Perfil de consulta inválido.' using errcode = '22023';
  end case;
end;
$$;

create function public.read_sicap_profile()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  account sicap_private.profile_accounts%rowtype;
  community public.communities%rowtype;
  driver public.drivers%rowtype;
  entries jsonb;
  related jsonb;
  checked_at timestamptz := statement_timestamp();
begin
  select * into account from sicap_private.profile_accounts where user_id = auth.uid();
  if not found then return null; end if;

  if account.community_id is not null then
    select * into community from public.communities where id = account.community_id and status = 'active';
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

  select * into driver from public.drivers where id = account.driver_id;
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

revoke execute on function public.link_sicap_profile(text, bigint, text) from public, anon;
revoke execute on function public.read_sicap_profile() from public, anon;
grant execute on function public.link_sicap_profile(text, bigint, text) to authenticated;
grant execute on function public.read_sicap_profile() to authenticated;

commit;
