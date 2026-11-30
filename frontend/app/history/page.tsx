"use client";

import { useState, useEffect, useMemo } from "react";
import { supabase } from "@/lib/supabase";
import { ALL_MODALITIES } from "@/types/workout";
import TopNav from "@/components/TopNav";
import BottomNav from "@/components/BottomNav";
import Toast, { ToastTone } from "@/components/Toast";
import {
  History,
  Search,
  Trash2,
  Dumbbell,
  Zap,
  Clock,
  Download,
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

function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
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
  const [modalityFilter, setModalityFilter] = useState("All");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    tone: ToastTone;
  } | null>(null);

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

      if (error) {
        setToast({
          message: `Failed to load workout history: ${error.message}`,
          tone: "error",
        });
      } else if (data) {
        const formatted: LogEntry[] = (data as unknown as RawLogRow[]).map(
          (row) => {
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
          }
        );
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
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      const matchesModality =
        modalityFilter === "All" || log.modality === modalityFilter;
      const matchesQuery =
        !q ||
        log.exercise_name.toLowerCase().includes(q) ||
        log.workout_title.toLowerCase().includes(q) ||
        log.movement_pattern.toLowerCase().includes(q);
      return matchesModality && matchesQuery;
    });
  }, [logs, search, modalityFilter]);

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
      setToast({ message: "Log entry removed.", tone: "info" });
    } else {
      setToast({
        message: "Failed to delete log entry.",
        tone: "error",
      });
    }
    setDeletingId(null);
  };

  const handleExportCsv = () => {
    if (filteredLogs.length === 0) {
      setToast({ message: "No logs to export.", tone: "info" });
      return;
    }

    const header = [
      "Date",
      "Workout",
      "Exercise",
      "Modality",
      "Sets",
      "Reps",
      "Weight",
      "Notes",
    ];
    const rows = filteredLogs.map((l) => [
      l.completed_at,
      l.workout_title,
      l.exercise_name,
      l.modality,
      l.logged_sets ?? "",
      l.logged_reps ?? "",
      l.logged_weight ?? "BW",
      l.notes ?? "",
    ]);

    const csv = [header, ...rows]
      .map((cols) =>
        cols
          .map((val) => `"${String(val).replaceAll('"', '""')}"`)
          .join(",")
      )
      .join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "repvault-history.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1C1917]">
      <TopNav />

      <main className="mx-auto max-w-5xl px-4 sm:px-6 pt-7 pb-24 md:pb-12">
        {/* Heading */}
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
              <History className="h-3 w-3" />
              Training Log
            </p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#1C1917]">
              Workout history.
            </h1>
            <p className="mt-1 text-sm text-[#78716C]">
              A clear record of every set, rep, and win—so your next session always starts ahead.
            </p>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-medium text-[#1C1917] hover:bg-stone-50 active:scale-[0.98] transition"
          >
            <Download className="h-3.5 w-3.5 text-[#78716C]" />
            Export log
          </button>
        </div>

        {!userId && !loading && (
          <div className="mb-6 rounded-2xl border border-amber-200 bg-[#FFFBEB] p-4 text-xs text-[#92400E]">
            Sign in to view your synced Supabase workout history.
          </div>
        )}

        {/* Summary KPI Cards */}
        {loading ? (
          <section className="mb-6 grid grid-cols-2 sm:grid-cols-3 gap-4">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="h-28 animate-pulse rounded-2xl border border-stone-200 bg-white p-5"
              />
            ))}
          </section>
        ) : (
          <section className="mb-6 grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                <span>Logged Exercises</span>
                <Dumbbell className="h-4 w-4 text-stone-400" />
              </div>
              <p className="mt-3 font-mono text-3xl font-bold tabular-nums text-[#1C1917]">
                {logs.length}
              </p>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                <span>Active Days</span>
                <Zap className="h-4 w-4 text-stone-400" />
              </div>
              <p className="mt-3 font-mono text-3xl font-bold tabular-nums text-[#1C1917]">
                {uniqueDays}
              </p>
            </div>

            <div className="col-span-2 sm:col-span-1 rounded-2xl border border-stone-200 bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                <span>Last Session</span>
                <Clock className="h-4 w-4 text-stone-400" />
              </div>
              <p className="mt-3 text-2xl font-bold tracking-tight text-[#1C1917] truncate">
                {logs[0] ? formatShortDate(logs[0].completed_at) : "—"}
              </p>
              {logs[0] && (
                <p className="mt-1 text-xs text-[#78716C]">
                  {formatTime(logs[0].completed_at)}
                </p>
              )}
            </div>
          </section>
        )}

        {/* Search & Modality Bar */}
        <div className="mb-7 flex flex-col sm:flex-row gap-3 rounded-2xl border border-stone-200 bg-white p-3 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-[#78716C]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by exercise, workout, or movement..."
              className="w-full rounded-xl border border-stone-200 bg-[#FAF9F6] py-2 pl-10 pr-4 text-sm text-[#1C1917] placeholder:text-stone-400 focus:border-[#1C1917] focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={modalityFilter}
            onChange={(e) => setModalityFilter(e.target.value)}
            className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-3 py-2 text-xs font-medium text-[#1C1917] focus:border-[#1C1917] focus:bg-white focus:outline-none"
          >
            <option value="All">All modalities</option>
            {ALL_MODALITIES.filter((m) => m !== "All").map((mod) => (
              <option key={mod} value={mod}>
                {mod}
              </option>
            ))}
          </select>
        </div>

        {/* Grouped History Timeline */}
        {loading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="h-24 animate-pulse rounded-2xl border border-stone-200 bg-white"
              />
            ))}
          </div>
        ) : groupedByDate.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white/70 p-12 text-center text-sm text-[#78716C]">
            <Dumbbell className="mx-auto mb-2.5 h-6 w-6 text-stone-400" />
            No logged exercises found. Finish a workout session to log it here.
          </div>
        ) : (
          <div className="space-y-8">
            {groupedByDate.map(([dateLabel, entries]) => (
              <section key={dateLabel} className="space-y-3">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                    {dateLabel}
                  </span>
                  <span className="h-px flex-1 bg-stone-200" />
                  <span className="font-mono text-[11px] text-[#78716C]">
                    {entries.length} {entries.length === 1 ? "entry" : "entries"}
                  </span>
                </div>

                <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-[0_1px_2px_rgba(28,25,23,0.04)] divide-y divide-stone-100">
                  {entries.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:px-5"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-base font-semibold text-[#1C1917]">
                            {entry.exercise_name}
                          </h3>
                          <span className="shrink-0 rounded-md border border-stone-200 bg-[#FAF9F6] px-2 py-0.5 text-[11px] font-medium text-[#78716C]">
                            {entry.modality}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[#78716C]">
                          {entry.workout_title} · {formatTime(entry.completed_at)}
                        </p>
                        {entry.notes && (
                          <p className="mt-1.5 text-xs text-[#78716C] italic">
                            &ldquo;{entry.notes}&rdquo;
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3">
                        <div className="flex items-center gap-2">
                          <div className="min-w-[54px] rounded-xl border border-stone-200 bg-[#FAF9F6] px-3 py-1.5 text-center">
                            <p className="text-[9px] font-semibold uppercase tracking-wider text-[#78716C]">
                              Sets
                            </p>
                            <p className="font-mono text-xs font-bold tabular-nums text-[#1C1917]">
                              {entry.logged_sets ?? "—"}
                            </p>
                          </div>

                          <div className="min-w-[54px] rounded-xl border border-stone-200 bg-[#FAF9F6] px-3 py-1.5 text-center">
                            <p className="text-[9px] font-semibold uppercase tracking-wider text-[#78716C]">
                              Reps
                            </p>
                            <p className="font-mono text-xs font-bold tabular-nums text-[#1C1917]">
                              {entry.logged_reps || "—"}
                            </p>
                          </div>

                          <div className="min-w-[64px] rounded-xl border border-emerald-200 bg-[#ECFDF5] px-3 py-1.5 text-center">
                            <p className="text-[9px] font-semibold uppercase tracking-wider text-[#047857]">
                              Weight
                            </p>
                            <p className="font-mono text-xs font-bold tabular-nums text-[#047857]">
                              {entry.logged_weight || "BW"}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteLog(entry.id)}
                          disabled={deletingId === entry.id}
                          className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40 transition"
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

      <Toast
        message={toast?.message || null}
        tone={toast?.tone ?? "info"}
        onDismiss={() => setToast(null)}
      />

      <BottomNav />
    </div>
  );
}
