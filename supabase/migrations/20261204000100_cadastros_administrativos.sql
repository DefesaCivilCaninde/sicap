begin;

create table public.communities (
  id bigint generated always as identity primary key,
  name text not null check (length(btrim(name)) between 1 and 100)
);

create unique index communities_name_unique
  on public.communities (lower(btrim(name)));

create table public.drivers (
  id bigint generated always as identity primary key,
  name text not null check (length(btrim(name)) between 1 and 100),
  phone text not null check (phone ~ '^[1-9][0-9]{9,10}$'),
  plate text not null check (plate ~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$'),
  color text not null check (length(btrim(color)) between 1 and 40),
  unique (phone, plate)
);

create table public.driver_communities (
  driver_id bigint references public.drivers on delete cascade,
  community_id bigint references public.communities on delete cascade,
  primary key (driver_id, community_id)
);

create table public.deliveries (
  id bigint generated always as identity primary key,
  driver_id bigint not null references public.drivers,
  community_id bigint not null references public.communities,
  scheduled_at timestamptz not null,
  unique (driver_id, scheduled_at)
);

create index deliveries_community_schedule_idx
  on public.deliveries (community_id, scheduled_at);

create function public.require_delivery_assignment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform 1
  from public.driver_communities
  where driver_id = new.driver_id and community_id = new.community_id
  for key share;

  if not found then
    raise exception 'Vincule o pipeiro à comunidade antes de agendar.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke execute on function public.require_delivery_assignment() from public;

create trigger deliveries_require_assignment
  before insert or update of driver_id, community_id on public.deliveries
  for each row execute function public.require_delivery_assignment();

alter table public.communities enable row level security;
alter table public.drivers enable row level security;
alter table public.driver_communities enable row level security;
alter table public.deliveries enable row level security;

revoke all on public.communities, public.drivers, public.driver_communities, public.deliveries
  from public, anon, authenticated;
grant select, insert, update, delete
  on public.communities, public.drivers, public.driver_communities, public.deliveries
  to authenticated;

create policy sicap_admin on public.communities for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'sicap_role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'sicap_role') = 'admin');
create policy sicap_admin on public.drivers for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'sicap_role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'sicap_role') = 'admin');
create policy sicap_admin on public.driver_communities for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'sicap_role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'sicap_role') = 'admin');
create policy sicap_admin on public.deliveries for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'sicap_role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'sicap_role') = 'admin');

commit;
