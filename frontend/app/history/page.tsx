"use client";

import { useState, useEffect, useMemo } from "react";
import { supabase } from "@/lib/supabase";
import { ALL_MODALITIES } from "@/types/workout";
import { computeStreakDays } from "@/lib/streak";
import { computeDailyCounts } from "@/lib/stats";
import TopNav from "@/components/TopNav";
import BottomNav from "@/components/BottomNav";
import Toast, { ToastTone } from "@/components/Toast";
import {
  Activity,
  Flame,
  Clock,
  Search,
  Trash2,
  Dumbbell,
  Download,
} from "lucide-react";

interface RawWorkoutJoin {
  title: string | null;
  estimated_minutes: number | null;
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
  workout_minutes: number | null;
}

type DateRangeOption = "7" | "30" | "90" | "all";

function formatDateHeading(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatRelativeDay(iso: string): string {
  const target = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const targetDay = new Date(target);
  targetDay.setHours(0, 0, 0, 0);

  const diffDays = Math.round(
    (today.getTime() - targetDay.getTime()) / (1000 * 60 * 60 * 24)
  );
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return target.toLocaleDateString(undefined, {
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
  const [dateRange, setDateRange] = useState<DateRangeOption>("30");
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
              title,
              estimated_minutes
            )
          )
        `
        )
        .eq("user_id", user.id)
        .order("completed_at", { ascending: false })
        .limit(300);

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
              workout_minutes: workout?.estimated_minutes ?? null,
            };
          }
        );
        setLogs(formatted);
      }

      setLoading(false);
    }

    loadHistory();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        loadHistory();
      } else {
        setUserId(null);
        setLogs([]);
        setLoading(false);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const rangeLogs = useMemo(() => {
    if (dateRange === "all" || logs.length === 0) return logs;
    const days = Number(dateRange);
    const cutoff = new Date();
    cutoff.setHours(0, 0, 0, 0);
    cutoff.setDate(cutoff.getDate() - (days - 1));
    return logs.filter((l) => new Date(l.completed_at) >= cutoff);
  }, [logs, dateRange]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rangeLogs.filter((log) => {
      const matchesModality =
        modalityFilter === "All" || log.modality === modalityFilter;
      const matchesQuery =
        !q ||
        log.exercise_name.toLowerCase().includes(q) ||
        log.workout_title.toLowerCase().includes(q) ||
        log.movement_pattern.toLowerCase().includes(q);
      return matchesModality && matchesQuery;
    });
  }, [rangeLogs, search, modalityFilter]);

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

  const activeDaysInRange = useMemo(() => {
    return new Set(rangeLogs.map((l) => formatDateHeading(l.completed_at))).size;
  }, [rangeLogs]);

  const streakDays = useMemo(
    () => computeStreakDays(logs.map((l) => l.completed_at)),
    [logs]
  );

  const exerciseSparkline = useMemo(
    () => computeDailyCounts(rangeLogs.map((l) => l.completed_at), 10),
    [rangeLogs]
  );

  const activeSparkline = useMemo(
    () => computeDailyCounts(logs.map((l) => l.completed_at), 14),
    [logs]
  );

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
        cols.map((val) => `"${String(val).replaceAll('"', '""')}"`).join(",")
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

  const maxExerciseBar = Math.max(1, ...exerciseSparkline);
  const maxActiveBar = Math.max(1, ...activeSparkline);
  const latestLog = logs[0] ?? null;

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1C1917]">
      <TopNav />

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-8 pb-24 md:pb-12">
        {/* Hero Heading */}
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-widest text-[#78716C]">
              <span className="h-px w-4 bg-stone-400" />
              Every Rep Counts
            </p>
            <h1 className="mt-1.5 text-3xl sm:text-4xl font-bold tracking-tight text-[#1C1917]">
              Your training <span className="text-[#78716C]">story.</span>
            </h1>
            <p className="mt-1 text-sm text-[#78716C]">
              The work you put in, one session at a time.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex items-center">
              <Clock className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#78716C]" />
              <select
                value={dateRange}
                onChange={(e) => setDateRange(e.target.value as DateRangeOption)}
                aria-label="Date range"
                className="rounded-xl border border-stone-200 bg-white py-2 pl-8 pr-3 text-xs font-medium text-[#1C1917] shadow-2xs focus:border-[#1C1917] focus:outline-none"
              >
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
                <option value="90">Last 90 days</option>
                <option value="all">All time</option>
              </select>
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-[#78716C] hover:text-[#1C1917] shadow-2xs active:scale-[0.98] transition"
              title="Export CSV"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Export</span>
            </button>
          </div>
        </div>

        {!userId && !loading && (
          <div className="mb-6 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-xs text-[#78716C] shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
            <span className="font-medium text-[#1C1917]">
              Sign in with your email
            </span>{" "}
            to sync your workouts and history across devices.
          </div>
        )}

        {/* Summary KPI Cards */}
        {loading ? (
          <section className="mb-9 grid grid-cols-1 md:grid-cols-3 gap-4">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="h-36 animate-pulse rounded-2xl border border-stone-200 bg-white p-5"
              />
            ))}
          </section>
        ) : (
          <section className="mb-9 grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* KPI 1: Logged Exercises */}
            <div className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
                  Logged Exercises
                </span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-stone-200 bg-[#FAF9F6] text-[#78716C]">
                  <Activity className="h-3.5 w-3.5" />
                </span>
              </div>

              <div className="mt-4 flex items-end justify-between gap-3">
                <div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-3xl font-bold tabular-nums text-[#1C1917]">
                      {rangeLogs.length}
                    </span>
                    <span className="text-xs text-[#78716C]">moves</span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#78716C]">
                    {dateRange === "all"
                      ? "All logged sessions"
                      : `In the last ${dateRange} days`}
                  </p>
                </div>

                {/* 10-bar stone sparkline (hidden when empty) */}
                {rangeLogs.length > 0 && (
                  <div className="flex items-end gap-1 h-7" aria-hidden="true">
                    {exerciseSparkline.map((count, i) => {
                      const pct =
                        count === 0
                          ? 18
                          : Math.max(28, Math.round((count / maxExerciseBar) * 100));
                      return (
                        <span
                          key={i}
                          className={`w-1.5 rounded-t-xs ${
                            count > 0 ? "bg-[#1C1917]" : "bg-stone-200"
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* KPI 2: Active Days */}
            <div className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
                  Active Days
                </span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-200 bg-[#ECFDF5] text-[#047857]">
                  <Flame className="h-3.5 w-3.5" />
                </span>
              </div>

              <div className="mt-4 flex items-end justify-between gap-3">
                <div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-3xl font-bold tabular-nums text-[#1C1917]">
                      {activeDaysInRange}
                    </span>
                    <span className="text-xs text-[#78716C]">
                      {activeDaysInRange === 1 ? "day" : "days"}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#78716C]">
                    {logs.length === 0 ? (
                      "Log a session to start your streak"
                    ) : (
                      <>
                        Current ·{" "}
                        <span className="font-medium text-[#047857]">
                          {streakDays} day streak
                        </span>
                      </>
                    )}
                  </p>
                </div>

                {/* 14-bar emerald sparkline (hidden when empty) */}
                {logs.length > 0 && (
                  <div className="flex items-end gap-0.5 h-7" aria-hidden="true">
                    {activeSparkline.map((count, i) => {
                      const pct =
                        count === 0
                          ? 18
                          : Math.max(30, Math.round((count / maxActiveBar) * 100));
                      return (
                        <span
                          key={i}
                          className={`w-1.5 rounded-t-xs ${
                            count > 0 ? "bg-emerald-500" : "bg-emerald-100"
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* KPI 3: Last Session */}
            <div className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
                  Last Session
                </span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-amber-200 bg-[#FFFBEB] text-[#92400E]">
                  <Clock className="h-3.5 w-3.5" />
                </span>
              </div>

              <div className="mt-4 flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-bold tracking-tight text-[#1C1917]">
                      {latestLog ? formatRelativeDay(latestLog.completed_at) : "—"}
                    </span>
                    {latestLog && (
                      <span className="font-mono text-xs text-[#78716C]">
                        {formatTime(latestLog.completed_at)}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 truncate text-[11px] text-[#78716C]">
                    {latestLog
                      ? `${latestLog.workout_title}${
                          latestLog.workout_minutes
                            ? ` · ${latestLog.workout_minutes} min`
                            : ""
                        }`
                      : "No sessions logged yet"}
                  </p>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Session Log Section Header + Inline Search/Filter */}
        <div className="mb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#78716C]">
              The Long Game
            </p>
            <h2 className="mt-0.5 text-lg font-bold tracking-tight text-[#1C1917]">
              Session log
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#78716C]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by exercise, workout..."
                className="w-full rounded-xl border border-stone-200 bg-white py-2 pl-8 pr-3 text-xs text-[#1C1917] placeholder:text-stone-400 shadow-2xs focus:border-[#1C1917] focus:outline-none"
              />
            </div>

            <select
              value={modalityFilter}
              onChange={(e) => setModalityFilter(e.target.value)}
              aria-label="Filter by modality"
              className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-[#1C1917] shadow-2xs focus:border-[#1C1917] focus:outline-none"
            >
              <option value="All">All modalities</option>
              {ALL_MODALITIES.filter((m) => m !== "All").map((mod) => (
                <option key={mod} value={mod}>
                  {mod}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Grouped History Timeline */}
        {loading ? (
          <div className="space-y-4">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="h-40 animate-pulse rounded-2xl border border-stone-200 bg-white"
              />
            ))}
          </div>
        ) : groupedByDate.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white/70 p-12 text-center text-sm text-[#78716C]">
            <Dumbbell className="mx-auto mb-2.5 h-6 w-6 text-stone-400" />
            No logged exercises found. Finish a workout session to log it here.
          </div>
        ) : (
          <div className="space-y-4">
            {groupedByDate.map(([dateLabel, entries]) => (
              <section
                key={dateLabel}
                className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-[0_1px_2px_rgba(28,25,23,0.04)]"
              >
                {/* Date Group Header Strip */}
                <div className="flex items-center justify-between border-b border-stone-100 bg-[#FAF9F6]/70 px-5 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#78716C]" />
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
                      {dateLabel}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-[#78716C]">
                    {String(entries.length).padStart(2, "0")}{" "}
                    {entries.length === 1 ? "log" : "logs"}
                  </span>
                </div>

                {/* Rows */}
                <div className="divide-y divide-stone-100">
                  {entries.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-sm font-semibold text-[#1C1917]">
                            {entry.exercise_name}
                          </h3>
                          <span className="shrink-0 rounded-md border border-stone-200 bg-[#FAF9F6] px-2 py-0.5 text-[10px] font-medium text-[#78716C]">
                            {entry.modality}
                          </span>
                        </div>
                        <p className="mt-1 flex items-center gap-1.5 text-xs text-[#78716C]">
                          <span className="inline-flex h-2.5 w-2.5 items-center justify-center rounded-full border border-stone-300">
                            <span className="h-1 w-1 rounded-full bg-[#78716C]" />
                          </span>
                          <span className="truncate">
                            {entry.workout_title} · {formatTime(entry.completed_at)}
                          </span>
                        </p>
                        {entry.notes && (
                          <p className="mt-1.5 text-xs text-[#78716C] italic">
                            &ldquo;{entry.notes}&rdquo;
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2">
                        <div className="flex items-center gap-1.5 font-mono text-xs tabular-nums">
                          <span className="rounded-lg border border-stone-200 bg-[#FAF9F6] px-2.5 py-1.5 font-medium text-[#1C1917]">
                            {entry.logged_sets ?? "—"} sets
                          </span>

                          <span className="rounded-lg border border-stone-200 bg-[#FAF9F6] px-2.5 py-1.5 font-medium text-[#1C1917]">
                            {entry.logged_reps || "—"} reps
                          </span>

                          <span className="rounded-lg border border-emerald-200 bg-[#ECFDF5] px-2.5 py-1.5 font-semibold text-[#047857]">
                            {entry.logged_weight || "BW"}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteLog(entry.id)}
                          disabled={deletingId === entry.id}
                          className="rounded-lg border border-stone-200 bg-white p-1.5 text-stone-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-40 active:scale-[0.98] transition"
                          title="Delete log"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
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
