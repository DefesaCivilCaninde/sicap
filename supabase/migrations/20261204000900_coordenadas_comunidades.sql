begin;

alter table public.communities
  add column latitude numeric(12,10),
  add column longitude numeric(13,10),
  add constraint communities_coordinates_check check (
    (latitude is null and longitude is null)
    or (
      latitude is not null and longitude is not null
      and latitude between -90 and 90
      and longitude between -180 and 180
    )
  );

commit;
