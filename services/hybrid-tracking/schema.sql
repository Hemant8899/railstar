-- Run once in the Supabase SQL Editor for the Railstar project.
create table if not exists public.railstar_live_observations (
  id bigint generated always as identity primary key,
  train_number text not null check (train_number ~ '^\d{5}$'),
  service_date date not null,
  reporter_user_id uuid not null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_meters double precision not null check (accuracy_meters between 0 and 100),
  observed_at timestamptz not null,
  received_at timestamptz not null default now(),
  source text not null check (source = 'PASSENGER_GPS'),
  speed_kmh double precision check (speed_kmh is null or speed_kmh between 0 and 220),
  heading_degrees double precision check (heading_degrees is null or (heading_degrees >= 0 and heading_degrees < 360)),
  consented boolean not null check (consented = true)
);
create index if not exists railstar_live_observations_train_time_idx
  on public.railstar_live_observations (train_number, service_date, observed_at desc);
create index if not exists railstar_live_observations_user_time_idx
  on public.railstar_live_observations (reporter_user_id, received_at desc);
alter table public.railstar_live_observations enable row level security;
revoke all on public.railstar_live_observations from anon, authenticated;
grant all on public.railstar_live_observations to service_role;
