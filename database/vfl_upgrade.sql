begin;
-- Additive VFL upgrade: preserves all existing production rows.
alter table public.players
  add column if not exists shirt_number smallint
  check (shirt_number between 0 and 99);

alter table public.fixtures
  drop constraint if exists fixtures_status_check;
alter table public.fixtures
  add constraint fixtures_status_check
  check (status in ('upcoming','live','finished','postponed'));
commit;
