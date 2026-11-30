-- RepVault initial schema & Row Level Security (RLS)
create extension if not exists "uuid-ossp";

-- 1. User Equipment Pantry
create table if not exists user_equipment (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  equipment_name text not null,
  is_available boolean default true,
  unique(user_id, equipment_name)
);

-- 2. Saved Workouts / Routines
create table if not exists workouts (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  source_url text,
  modality text not null,
  estimated_minutes int default 30,
  created_at timestamptz default now()
);

-- 3. Exercises
create table if not exists exercises (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  workout_id uuid references workouts(id) on delete cascade,
  name text not null,
  modality text not null,
  movement_pattern text not null,
  equipment_required text[] default '{}',
  sets int default 3,
  reps text default '8-12',
  weight_target text default '',
  rest_seconds int default 60,
  rpe text default '',
  form_cues text[] default '{}',
  youtube_url text,
  sort_order int default 0,
  created_at timestamptz default now()
);

-- 4. Workout Session Logs
create table if not exists exercise_logs (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise_id uuid references exercises(id) on delete cascade,
  logged_sets int,
  logged_reps text,
  logged_weight text,
  notes text,
  completed_at timestamptz default now()
);

-- Indexes for user-scoped queries
create index if not exists idx_user_equipment_user_id on user_equipment(user_id);
create index if not exists idx_workouts_user_id on workouts(user_id, created_at desc);
create index if not exists idx_exercises_user_id on exercises(user_id);
create index if not exists idx_exercises_workout_id on exercises(workout_id, sort_order);
create index if not exists idx_exercise_logs_user_id on exercise_logs(user_id, completed_at desc);
create index if not exists idx_exercise_logs_exercise_id on exercise_logs(exercise_id, completed_at desc);

-- Row Level Security (strict read + write isolation)
alter table user_equipment enable row level security;
alter table workouts enable row level security;
alter table exercises enable row level security;
alter table exercise_logs enable row level security;

drop policy if exists "Users manage own equipment" on user_equipment;
create policy "Users manage own equipment" on user_equipment
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own workouts" on workouts;
create policy "Users manage own workouts" on workouts
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own exercises" on exercises;
create policy "Users manage own exercises" on exercises
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own logs" on exercise_logs;
create policy "Users manage own logs" on exercise_logs
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
