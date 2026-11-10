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

create table if not exists public.fixtures (
  id text primary key,
  home_team_id text not null references public.teams(id) on update cascade on delete restrict,
  away_team_id text not null references public.teams(id) on update cascade on delete restrict,
  kickoff_at timestamptz not null,
  status text not null default 'upcoming' check (status in ('upcoming','live','finished')),
  home_score integer,
  away_score integer,
  created_at timestamptz not null default now(),
  check (home_team_id <> away_team_id)
);

create table if not exists public.news (
  id text primary key,
  title text not null,
  body text not null,
  published_at timestamptz not null default now(),
  author_id uuid references auth.users(id) on delete set null
);

alter table public.admin_users enable row level security;
alter table public.teams enable row level security;
alter table public.players enable row level security;
alter table public.fixtures enable row level security;
alter table public.news enable row level security;

grant usage on schema public to service_role;
grant all privileges on table public.admin_users, public.teams, public.players, public.fixtures, public.news to service_role;

-- The Vercel API reads and writes via its server-only service role key.
-- Do not expose SUPABASE_SERVICE_ROLE_KEY in browser code.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('team-logos', 'team-logos', true, 5242880, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/png','image/jpeg','image/webp'];

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('league-media', 'league-media', true, 5242880, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/png','image/jpeg','image/webp'];

