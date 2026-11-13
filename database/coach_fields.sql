-- Safe additive change: preserves all existing teams and their current details.
alter table public.teams add column if not exists coach_name text not null default '';
alter table public.teams add column if not exists coach_photo_path text;
