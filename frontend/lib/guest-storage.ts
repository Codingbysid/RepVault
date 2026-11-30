import { computeStreakDays } from "@/lib/streak";
import { ExerciseLastLog, Workout } from "@/types/workout";

export const DEFAULT_ACTIVE_EQUIPMENT = ["Bodyweight"];
export const GUEST_WORKOUTS_KEY = "repvault_guest_workouts";
export const GUEST_EQUIPMENT_KEY = "repvault_guest_equipment";
export const GUEST_LOGS_KEY = "repvault_guest_logs";
export const SESSION_DRAFTS_KEY = "repvault_session_drafts";

export interface SessionDraft {
  completed?: boolean;
  session_notes?: string;
}

export interface GuestLogSnapshot {
  exercise_id: string;
  logged_sets: number;
  logged_reps: string;
  logged_weight: string;
  notes: string | null;
  completed_at: string;
}

export function readLocalJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeLocalJson<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function applySessionDrafts(workouts: Workout[]): Workout[] {
  const drafts = readLocalJson<Record<string, SessionDraft>>(
    SESSION_DRAFTS_KEY,
    {}
  );
  if (Object.keys(drafts).length === 0) return workouts;
  return workouts.map((w) => ({
    ...w,
    exercises: w.exercises.map((ex) => {
      const draft = drafts[ex.id];
      return draft
        ? {
            ...ex,
            completed: draft.completed ?? ex.completed,
            session_notes: draft.session_notes ?? ex.session_notes,
          }
        : ex;
    }),
  }));
}

export function applyGuestLogs(workouts: Workout[]): {
  workouts: Workout[];
  streak: number;
  dates: string[];
} {
  const guestLogs = readLocalJson<GuestLogSnapshot[]>(GUEST_LOGS_KEY, []);
  const latestMap = new Map<string, ExerciseLastLog>();
  const dates: string[] = [];

  for (const row of guestLogs) {
    dates.push(row.completed_at);
    if (!latestMap.has(row.exercise_id)) {
      latestMap.set(row.exercise_id, {
        logged_sets: row.logged_sets,
        logged_reps: row.logged_reps,
        logged_weight: row.logged_weight,
        completed_at: row.completed_at,
      });
    }
  }

  return {
    workouts: workouts.map((w) => ({
      ...w,
      exercises: w.exercises.map((ex) => ({
        ...ex,
        last_log: latestMap.get(ex.id) ?? ex.last_log ?? null,
      })),
    })),
    streak: computeStreakDays(dates),
    dates,
  };
}

export function summarizeLoggedWeight(
  setsCompleted: { weight: string }[],
  fallbackTarget?: string
): string {
  const weights = setsCompleted.map((s) => s.weight.trim()).filter(Boolean);
  if (weights.length === 0) {
    return fallbackTarget?.trim() || "";
  }
  const unique: string[] = [];
  for (const w of weights) {
    if (!unique.includes(w)) unique.push(w);
  }
  if (unique.length === 1) return unique[0];
  if (unique.length <= 3) return unique.join(", ");

  let bestWeight = unique[unique.length - 1];
  let bestNum = -Infinity;
  for (const w of unique) {
    const m = w.match(/(\d+(?:\.\d+)?)/);
    if (m) {
      const val = parseFloat(m[1]);
      if (val > bestNum) {
        bestNum = val;
        bestWeight = w;
      }
    }
  }
  return `${bestWeight} top`;
}
