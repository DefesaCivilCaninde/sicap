begin;

create extension if not exists pgcrypto with schema extensions;
create schema sicap_private;
revoke all on schema sicap_private from public, anon, authenticated;

alter table public.communities
  add column contact_name text check (length(btrim(contact_name)) between 1 and 100),
  add column gcda_number text check (gcda_number ~ '^[0-9]{1,30}$'),
  add column card_suffix text unique check (card_suffix ~ '^[0-9]{6}$'),
  add column status text not null default 'active' check (status in ('active', 'inactive', 'suspended'));

create table sicap_private.pointer_credentials (
  community_id bigint primary key references public.communities on delete cascade,
  password_hash text not null
);
revoke all on sicap_private.pointer_credentials from public, anon, authenticated;
alter table sicap_private.pointer_credentials enable row level security;

create function public.create_sicap_community(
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
declare
  new_community bigint;
begin
  if (auth.jwt() -> 'app_metadata' ->> 'sicap_role') is distinct from 'admin' then
    raise exception 'Acesso administrativo necessário.' using errcode = '42501';
  end if;

  if pointer_name is null or gcda is null or card_user is null
     or cpf_prefix is null or cpf_prefix !~ '^[0-9]{6}$' then
    raise exception 'Dados do apontador inválidos.' using errcode = '23514';
  end if;

  insert into public.communities (name, contact_name, gcda_number, card_suffix, status)
  values (btrim(community_name), btrim(pointer_name), gcda, card_user, community_status)
  returning id into new_community;

  insert into sicap_private.pointer_credentials (community_id, password_hash)
  values (new_community, extensions.crypt(cpf_prefix, extensions.gen_salt('bf', 12)));
end;
$$;

revoke execute on function public.create_sicap_community(text, text, text, text, text, text) from public, anon;
grant execute on function public.create_sicap_community(text, text, text, text, text, text) to authenticated;

commit;
