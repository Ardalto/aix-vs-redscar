-- Schema oficial do projeto Supabase "aix-vs-redscar" (sa-east-1)
-- Tabelas de Ranking Online Global: Solo (leaderboard_solo) e Raids em Dupla (leaderboard_duo)

create table if not exists public.leaderboard_solo (
  id bigint generated always as identity primary key,
  player_name text not null check (char_length(player_name) between 1 and 12 and player_name ~ '^[A-Z0-9_-]+$'),
  char_id text not null check (char_id in ('aix', 'aiz')),
  diff text not null check (diff in ('e', 'n', 'h', 'x')),
  score integer not null check (score between 1 and 500000),
  xp integer not null default 0 check (xp between 0 and 500000),
  rank text not null check (rank in ('SSS', 'SS', 'S', 'A', 'B', 'C')),
  time_sec integer not null check (time_sec between 3 and 7200),
  no_damage boolean not null default false,
  field_num integer not null default 1 check (field_num between 1 and 999),
  created_at timestamptz not null default now()
);

create table if not exists public.leaderboard_duo (
  id bigint generated always as identity primary key,
  p1_name text not null check (char_length(p1_name) between 1 and 12 and p1_name ~ '^[A-Z0-9_-]+$'),
  p2_name text not null check (char_length(p2_name) between 1 and 12 and p2_name ~ '^[A-Z0-9_-]+$'),
  p1_char text not null check (p1_char in ('aix', 'aiz')),
  p2_char text not null check (p2_char in ('aix', 'aiz')),
  diff text not null check (diff in ('e', 'n', 'h', 'x')),
  score integer not null check (score between 1 and 1000000),
  rank text not null check (rank in ('SSS', 'SS', 'S', 'A', 'B', 'C')),
  time_sec integer not null check (time_sec between 3 and 7200),
  no_damage boolean not null default false,
  field_num integer not null default 1 check (field_num between 1 and 999),
  created_at timestamptz not null default now()
);

create index if not exists idx_lb_solo_score on public.leaderboard_solo (score desc, time_sec asc);
create index if not exists idx_lb_solo_diff_score on public.leaderboard_solo (diff, score desc, time_sec asc);
create index if not exists idx_lb_duo_score on public.leaderboard_duo (score desc, time_sec asc);
create index if not exists idx_lb_duo_diff_score on public.leaderboard_duo (diff, score desc, time_sec asc);

alter table public.leaderboard_solo enable row level security;
alter table public.leaderboard_duo enable row level security;

grant usage on schema public to anon, authenticated;
grant select, insert on table public.leaderboard_solo to anon, authenticated;
grant select, insert on table public.leaderboard_duo to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

create policy "Public read solo leaderboard"
  on public.leaderboard_solo for select to anon, authenticated using (true);

create policy "Public insert solo leaderboard"
  on public.leaderboard_solo for insert to anon, authenticated
  with check (score between 1 and 500000 and time_sec between 3 and 7200 and char_length(player_name) between 1 and 12);

create policy "Public read duo leaderboard"
  on public.leaderboard_duo for select to anon, authenticated using (true);

create policy "Public insert duo leaderboard"
  on public.leaderboard_duo for insert to anon, authenticated
  with check (score between 1 and 1000000 and time_sec between 3 and 7200 and char_length(p1_name) between 1 and 12 and char_length(p2_name) between 1 and 12);
