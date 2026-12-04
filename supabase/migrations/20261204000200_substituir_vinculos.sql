begin;

create function public.replace_driver_communities(target_driver bigint, target_communities bigint[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform id from public.drivers where id = target_driver for update;
  if not found then
    raise exception 'Pipeiro indisponível.' using errcode = '42501';
  end if;

  delete from public.driver_communities
  where driver_id = target_driver and not (community_id = any(target_communities));

  insert into public.driver_communities (driver_id, community_id)
  select target_driver, community_id from unnest(target_communities) as selected(community_id)
  on conflict do nothing;
end;
$$;

revoke execute on function public.replace_driver_communities(bigint, bigint[]) from public, anon;
grant execute on function public.replace_driver_communities(bigint, bigint[]) to authenticated;

commit;
