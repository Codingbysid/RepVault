-- Add workout_sessions table so finished sessions can be reconstructed cleanly
create table if not exists workout_sessions (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  workout_id uuid references workouts(id) on delete set null,
  completed_exercises int not null default 0,
  started_at timestamptz default now(),
  completed_at timestamptz default now(),
  notes text
);

alter table exercise_logs
  add column if not exists session_id uuid references workout_sessions(id) on delete set null;

create index if not exists idx_workout_sessions_user_id
  on workout_sessions(user_id, completed_at desc);

create index if not exists idx_exercise_logs_session_id
  on exercise_logs(session_id);

alter table workout_sessions enable row level security;

drop policy if exists "Users manage own sessions" on workout_sessions;
create policy "Users manage own sessions" on workout_sessions
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
