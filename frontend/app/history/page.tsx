"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import {
  ArrowLeft,
  History,
  Search,
  Calendar,
  Trash2,
  Loader2,
  Dumbbell,
} from "lucide-react";

interface RawWorkoutJoin {
  title: string | null;
}

interface RawExerciseJoin {
  name: string | null;
  modality: string | null;
  movement_pattern: string | null;
  workouts: RawWorkoutJoin | RawWorkoutJoin[] | null;
}

interface RawLogRow {
  id: string;
  logged_sets: number | null;
  logged_reps: string | null;
  logged_weight: string | null;
  notes: string | null;
  completed_at: string;
  exercises: RawExerciseJoin | RawExerciseJoin[] | null;
}

interface LogEntry {
  id: string;
  logged_sets: number | null;
  logged_reps: string | null;
  logged_weight: string | null;
  notes: string | null;
  completed_at: string;
  exercise_name: string;
  modality: string;
  movement_pattern: string;
  workout_title: string;
}

function formatDateHeading(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function WorkoutHistoryPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    async function loadHistory() {
      setLoading(true);
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!mounted) return;
      if (!user) {
        setUserId(null);
        setLoading(false);
        return;
      }

      setUserId(user.id);

      const { data, error } = await supabase
        .from("exercise_logs")
        .select(
          `
          id,
          logged_sets,
          logged_reps,
          logged_weight,
          notes,
          completed_at,
          exercises (
            name,
            modality,
            movement_pattern,
            workouts (
              title
            )
          )
        `
        )
        .eq("user_id", user.id)
        .order("completed_at", { ascending: false })
        .limit(200);

      if (!mounted) return;

      if (!error && data) {
        const formatted: LogEntry[] = (data as unknown as RawLogRow[]).map((row) => {
          const ex = Array.isArray(row.exercises)
            ? row.exercises[0]
            : row.exercises;
          const workout = ex?.workouts
            ? Array.isArray(ex.workouts)
              ? ex.workouts[0]
              : ex.workouts
            : null;

          return {
            id: row.id,
            logged_sets: row.logged_sets,
            logged_reps: row.logged_reps,
            logged_weight: row.logged_weight,
            notes: row.notes,
            completed_at: row.completed_at,
            exercise_name: ex?.name || "Deleted Exercise",
            modality: ex?.modality || "General",
            movement_pattern: ex?.movement_pattern || "",
            workout_title: workout?.title || "Standalone Exercise",
          };
        });
        setLogs(formatted);
      }

      setLoading(false);
    }

    loadHistory();
    return () => {
      mounted = false;
    };
  }, []);

  const filteredLogs = useMemo(() => {
    if (!search.trim()) return logs;
    const q = search.toLowerCase();
    return logs.filter(
      (log) =>
        log.exercise_name.toLowerCase().includes(q) ||
        log.workout_title.toLowerCase().includes(q) ||
        log.movement_pattern.toLowerCase().includes(q)
    );
  }, [logs, search]);

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, LogEntry[]>();
    for (const log of filteredLogs) {
      const dateKey = formatDateHeading(log.completed_at);
      const existing = groups.get(dateKey) || [];
      existing.push(log);
      groups.set(dateKey, existing);
    }
    return Array.from(groups.entries());
  }, [filteredLogs]);

  const uniqueDays = useMemo(() => {
    return new Set(logs.map((l) => formatDateHeading(l.completed_at))).size;
  }, [logs]);

  const handleDeleteLog = async (logId: string) => {
    if (!userId) return;
    setDeletingId(logId);
    const { error } = await supabase
      .from("exercise_logs")
      .delete()
      .eq("id", logId)
      .eq("user_id", userId);

    if (!error) {
      setLogs((prev) => prev.filter((l) => l.id !== logId));
    } else {
      alert("Failed to delete log entry.");
    }
    setDeletingId(null);
  };

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 p-6 max-w-5xl mx-auto">
      {/* Header */}
      <header className="mb-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="rounded-lg border border-zinc-800 bg-zinc-900 p-2 text-zinc-400 hover:text-zinc-100"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-xl font-bold flex items-center gap-2">
              <History className="h-5 w-5 text-indigo-400" />
              Workout History
            </h1>
            <p className="text-xs text-zinc-400">
              Logged sets, reps, and weights from your completed sessions.
            </p>
          </div>
        </div>
      </header>

      {!userId && !loading && (
        <div className="mb-6 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
          Sign in on the main dashboard to view your synced Supabase workout history.
        </div>
      )}

      {/* Summary Stats */}
      <section className="mb-6 grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
          <p className="text-xs text-zinc-400">Logged Exercises</p>
          <p className="mt-1 text-2xl font-bold text-zinc-100">{logs.length}</p>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
          <p className="text-xs text-zinc-400">Active Days</p>
          <p className="mt-1 text-2xl font-bold text-indigo-400">{uniqueDays}</p>
        </div>
        <div className="col-span-2 sm:col-span-1 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
          <p className="text-xs text-zinc-400">Last Session</p>
          <p className="mt-1 text-sm font-semibold text-zinc-200 truncate">
            {logs[0] ? formatDateHeading(logs[0].completed_at) : "—"}
          </p>
        </div>
      </section>

      {/* Search Bar */}
      <div className="relative mb-6">
        <Search className="absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by exercise name, workout, or movement pattern..."
          className="w-full rounded-xl border border-zinc-800 bg-zinc-900/70 py-2.5 pl-10 pr-4 text-sm text-zinc-100 focus:border-indigo-500 focus:outline-none"
        />
      </div>

      {/* Grouped History Timeline */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-zinc-500">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : groupedByDate.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 p-12 text-center text-sm text-zinc-500">
          <Dumbbell className="mx-auto mb-2 h-6 w-6 text-zinc-600" />
          No logged exercises found. Check off exercises during a workout to log them here.
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByDate.map(([dateLabel, entries]) => (
            <section key={dateLabel} className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                <Calendar className="h-3.5 w-3.5 text-indigo-400" />
                {dateLabel}
                <span className="text-zinc-600">({entries.length})</span>
              </div>

              <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/50 divide-y divide-zinc-800/80">
                {entries.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="truncate text-sm font-semibold text-zinc-100">
                          {entry.exercise_name}
                        </h3>
                        <span className="shrink-0 rounded bg-indigo-500/15 px-2 py-0.5 text-[10px] font-medium text-indigo-300">
                          {entry.modality}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-zinc-500">
                        {entry.workout_title} • {formatTime(entry.completed_at)}
                      </p>
                      {entry.notes && (
                        <p className="mt-1 text-xs text-zinc-400 italic">
                          &ldquo;{entry.notes}&rdquo;
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4">
                      <div className="flex items-center gap-2 text-xs font-mono">
                        <span className="rounded-md bg-zinc-950 border border-zinc-800 px-2.5 py-1 text-zinc-200">
                          {entry.logged_sets ?? "—"} sets
                        </span>
                        <span className="rounded-md bg-zinc-950 border border-zinc-800 px-2.5 py-1 text-zinc-200">
                          {entry.logged_reps || "—"} reps
                        </span>
                        <span className="rounded-md bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 text-emerald-300">
                          {entry.logged_weight || "BW"}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteLog(entry.id)}
                        disabled={deletingId === entry.id}
                        className="rounded-lg p-1.5 text-zinc-500 hover:bg-red-500/15 hover:text-red-400 disabled:opacity-40 transition"
                        title="Delete log"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}
