-- Run this in Supabase SQL Editor for the Viva Fantasy League project.
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.teams (
  id text primary key,
  name text not null,
  short_name text not null,
  primary_color text not null default '#581b34',
  secondary_color text not null default '#efd493',
  logo_path text,
  created_at timestamptz not null default now()
);

-- Additive profile fields for existing league records; this leaves current data intact.
alter table public.teams add column if not exists jersey_path text;
alter table public.teams add column if not exists coach_name text not null default '';
alter table public.teams add column if not exists coach_photo_path text;

create table if not exists public.players (
  id text primary key,
  name text not null,
  team_id text not null references public.teams(id) on update cascade on delete restrict,
  position text not null check (position in ('GK','DEF','MID','FWD')),
  price numeric(5,1) not null default 5,
  created_at timestamptz not null default now()
);

alter table public.players add column if not exists bio text not null default '';
alter table public.players add column if not exists photo_path text;
alter table public.players add column if not exists shirt_number smallint check (shirt_number between 0 and 99);

create table if not exists public.fixtures (
  id text primary key,
  home_team_id text not null references public.teams(id) on update cascade on delete restrict,
  away_team_id text not null references public.teams(id) on update cascade on delete restrict,
  kickoff_at timestamptz not null,
  status text not null default 'upcoming' check (status in ('upcoming','live','finished')),
  home_score integer,
  away_score integer,
  created_at timestamptz not null default now(),
  gameweek smallint not null default 1 check (gameweek > 0),
  check (home_team_id <> away_team_id)
);

alter table public.fixtures add column if not exists gameweek smallint not null default 1;
alter table public.fixtures drop constraint if exists fixtures_status_check;
alter table public.fixtures add constraint fixtures_status_check check (status in ('upcoming','live','finished','postponed'));

create table if not exists public.player_match_stats (
  fixture_id text not null references public.fixtures(id) on update cascade on delete cascade,
  player_id text not null references public.players(id) on update cascade on delete cascade,
  minutes_played smallint not null default 0 check (minutes_played between 0 and 150),
  goals smallint not null default 0 check (goals >= 0),
  assists smallint not null default 0 check (assists >= 0),
  clean_sheet boolean not null default false,
  saves smallint not null default 0 check (saves >= 0),
  penalty_saves smallint not null default 0 check (penalty_saves >= 0),
  goals_conceded smallint not null default 0 check (goals_conceded >= 0),
  defensive_contributions smallint not null default 0 check (defensive_contributions >= 0),
  yellow_cards smallint not null default 0 check (yellow_cards >= 0),
  red_cards smallint not null default 0 check (red_cards >= 0),
  penalties_missed smallint not null default 0 check (penalties_missed >= 0),
  own_goals smallint not null default 0 check (own_goals >= 0),
  bps integer not null default 0,
  points integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (fixture_id, player_id)
);

create table if not exists public.news (
  id text primary key,
  title text not null,
  body text not null,
  published_at timestamptz not null default now(),
  author_id uuid references auth.users(id) on delete set null
);

-- Friend leagues and manager squads. These additions do not alter existing league data.
create table if not exists public.fantasy_manager_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  updated_at timestamptz not null default now()
);

create table if not exists public.fantasy_leagues (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 50),
  invite_code text not null unique check (char_length(invite_code) between 6 and 10),
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.fantasy_league_members (
  league_id uuid not null references public.fantasy_leagues(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (league_id, user_id)
);

create table if not exists public.fantasy_squads (
  user_id uuid not null references auth.users(id) on delete cascade,
  gameweek smallint not null check (gameweek > 0),
  player_ids text[] not null,
  bench_ids text[] not null,
  lineup jsonb not null,
  captain_id text not null,
  vice_captain_id text not null,
  formation text not null,
  chip text check (chip in ('wildcard','free-hit','bench-boost','triple-captain')),
  transfer_penalty smallint not null default 0 check (transfer_penalty >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, gameweek)
);

create table if not exists public.team_of_week (
  gameweek smallint primary key check (gameweek > 0),
  formation text not null,
  player_ids text[] not null,
  total_points integer not null default 0,
  published_by uuid references auth.users(id) on delete set null,
  published_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;
alter table public.teams enable row level security;
alter table public.players enable row level security;
alter table public.fixtures enable row level security;
alter table public.player_match_stats enable row level security;
alter table public.news enable row level security;
alter table public.fantasy_manager_profiles enable row level security;
alter table public.fantasy_leagues enable row level security;
alter table public.fantasy_league_members enable row level security;
alter table public.fantasy_squads enable row level security;
alter table public.team_of_week enable row level security;

grant usage on schema public to service_role;
grant all privileges on table public.admin_users, public.teams, public.players, public.fixtures, public.news, public.player_match_stats, public.fantasy_manager_profiles, public.fantasy_leagues, public.fantasy_league_members, public.fantasy_squads, public.team_of_week to service_role;

-- The Vercel API reads and writes via its server-only service role key.
-- Do not expose SUPABASE_SERVICE_ROLE_KEY in browser code.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('team-logos', 'team-logos', true, 5242880, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/png','image/jpeg','image/webp'];

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('league-media', 'league-media', true, 5242880, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/png','image/jpeg','image/webp'];
