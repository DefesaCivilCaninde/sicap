begin;

create function public.update_sicap_community(
  target_community bigint,
  community_name text,
  pointer_name text,
  gcda text,
  card_user text,
  cpf_prefix text,
  community_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (auth.jwt() -> 'app_metadata' ->> 'sicap_role') is distinct from 'admin' then
    raise exception 'Acesso administrativo necessário.' using errcode = '42501';
  end if;

  if pointer_name is null or gcda is null or card_user is null
     or (cpf_prefix is not null and cpf_prefix !~ '^[0-9]{6}$') then
    raise exception 'Dados do apontador inválidos.' using errcode = '23514';
  end if;

  update public.communities
  set name = btrim(community_name),
      contact_name = btrim(pointer_name),
      gcda_number = gcda,
      card_suffix = card_user,
      status = community_status
  where id = target_community;

  if not found then
    raise exception 'Comunidade indisponível.' using errcode = 'P0002';
  end if;

  if cpf_prefix is not null then
    insert into sicap_private.pointer_credentials (community_id, password_hash)
    values (target_community, extensions.crypt(cpf_prefix, extensions.gen_salt('bf', 12)))
    on conflict (community_id) do update set password_hash = excluded.password_hash;
  elsif not exists (
    select 1 from sicap_private.pointer_credentials where community_id = target_community
  ) then
    raise exception 'Informe a senha para concluir o cadastro do apontador.' using errcode = '23514';
  end if;
end;
$$;

revoke execute on function public.update_sicap_community(bigint, text, text, text, text, text, text) from public, anon;
grant execute on function public.update_sicap_community(bigint, text, text, text, text, text, text) to authenticated;

commit;
