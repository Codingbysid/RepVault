"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "@/lib/supabase";
import { fetchUserEquipment } from "@/lib/equipment";
import { insertWorkoutWithExercises, NewWorkoutInput } from "@/lib/workouts-db";
import { computeStreakDays } from "@/lib/streak";
import { CompletedExercisePayload } from "@/components/ActiveSessionView";
import { Exercise, ExerciseLastLog, Workout } from "@/types/workout";

const DEFAULT_ACTIVE_EQUIPMENT = ["Bodyweight"];
const GUEST_WORKOUTS_KEY = "repvault_guest_workouts";
const GUEST_EQUIPMENT_KEY = "repvault_guest_equipment";
const GUEST_LOGS_KEY = "repvault_guest_logs";
const SESSION_DRAFTS_KEY = "repvault_session_drafts";

interface SessionDraft {
  completed?: boolean;
  session_notes?: string;
}

interface GuestLogSnapshot {
  exercise_id: string;
  logged_sets: number;
  logged_reps: string;
  logged_weight: string;
  notes: string | null;
  completed_at: string;
}

function readLocalJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalJson<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function applySessionDrafts(workouts: Workout[]): Workout[] {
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

function applyGuestLogs(workouts: Workout[]): {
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

function summarizeLoggedWeight(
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

export function useWorkouts() {
  const [userId, setUserId] = useState<string | null>(null);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [availableEquipment, setAvailableEquipment] = useState<string[]>(
    DEFAULT_ACTIVE_EQUIPMENT
  );
  const [loadingData, setLoadingData] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [pendingGuestWorkouts, setPendingGuestWorkouts] = useState<Workout[]>([]);
  const [streakDays, setStreakDays] = useState(0);

  const workoutsRef = useRef<Workout[]>(workouts);
  const logDatesRef = useRef<string[]>([]);

  useEffect(() => {
    workoutsRef.current = workouts;
  }, [workouts]);

  const clearSyncError = useCallback(() => setSyncError(null), []);

  // 1. Initial load: auth check + fetch workouts, equipment, and latest logs
  useEffect(() => {
    let mounted = true;

    async function init() {
      setLoadingData(true);
      setSyncError(null);

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!mounted) return;

      const guestWorkouts = readLocalJson<Workout[]>(GUEST_WORKOUTS_KEY, []);
      const guestEquip = readLocalJson<string[]>(
        GUEST_EQUIPMENT_KEY,
        DEFAULT_ACTIVE_EQUIPMENT
      );

      if (!user) {
        const applied = applyGuestLogs(applySessionDrafts(guestWorkouts));
        logDatesRef.current = applied.dates;
        setUserId(null);
        setWorkouts(applied.workouts);
        setPendingGuestWorkouts([]);
        setAvailableEquipment(
          guestEquip.length > 0 ? guestEquip : DEFAULT_ACTIVE_EQUIPMENT
        );
        setStreakDays(applied.streak);
        setLoadingData(false);
        return;
      }

      setUserId(user.id);
      setPendingGuestWorkouts(guestWorkouts);

      try {
        const [workoutsRes, equipmentList, logsRes] = await Promise.all([
          supabase
            .from("workouts")
            .select("*, exercises(*)")
            .eq("user_id", user.id)
            .order("created_at", { ascending: false }),
          fetchUserEquipment(user.id),
          supabase
            .from("exercise_logs")
            .select(
              "exercise_id, logged_sets, logged_reps, logged_weight, completed_at"
            )
            .eq("user_id", user.id)
            .order("completed_at", { ascending: false }),
        ]);

        if (!mounted) return;

        if (workoutsRes.error) {
          throw new Error(workoutsRes.error.message);
        }

        const latestLogByExercise = new Map<string, ExerciseLastLog>();
        const logDates: string[] = [];
        if (!logsRes.error && logsRes.data) {
          for (const row of logsRes.data) {
            logDates.push(row.completed_at);
            if (!latestLogByExercise.has(row.exercise_id)) {
              latestLogByExercise.set(row.exercise_id, {
                logged_sets: row.logged_sets,
                logged_reps: row.logged_reps,
                logged_weight: row.logged_weight,
                completed_at: row.completed_at,
              });
            }
          }
        }
        logDatesRef.current = logDates;
        setStreakDays(computeStreakDays(logDates));

        const formatted: Workout[] = (workoutsRes.data || []).map((w) => ({
          id: w.id,
          title: w.title,
          modality: w.modality,
          estimated_minutes: w.estimated_minutes,
          source_url: w.source_url,
          exercises: (w.exercises || [])
            .sort(
              (a: { sort_order?: number }, b: { sort_order?: number }) =>
                (a.sort_order ?? 0) - (b.sort_order ?? 0)
            )
            .map((ex: Exercise) => ({
              ...ex,
              last_log: latestLogByExercise.get(ex.id) ?? null,
            })),
        }));

        setWorkouts(applySessionDrafts(formatted));
        setAvailableEquipment(equipmentList);
      } catch (err) {
        if (mounted) {
          setSyncError(
            err instanceof Error ? err.message : "Failed to load your library."
          );
        }
      } finally {
        if (mounted) setLoadingData(false);
      }
    }

    init();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        init();
      } else {
        const guestWorkouts = readLocalJson<Workout[]>(GUEST_WORKOUTS_KEY, []);
        const guestEquip = readLocalJson<string[]>(
          GUEST_EQUIPMENT_KEY,
          DEFAULT_ACTIVE_EQUIPMENT
        );
        const applied = applyGuestLogs(applySessionDrafts(guestWorkouts));
        logDatesRef.current = applied.dates;
        setUserId(null);
        setWorkouts(applied.workouts);
        setPendingGuestWorkouts([]);
        setAvailableEquipment(
          guestEquip.length > 0 ? guestEquip : DEFAULT_ACTIVE_EQUIPMENT
        );
        setStreakDays(applied.streak);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // 2. Save a newly extracted workout + its exercises
  const saveWorkout = useCallback(
    async (extracted: NewWorkoutInput) => {
      setSyncError(null);

      if (!userId) {
        const localWorkout: Workout = {
          id: crypto.randomUUID(),
          ...extracted,
          exercises: extracted.exercises.map((ex) => ({
            ...ex,
            id: crypto.randomUUID(),
            last_log: null,
          })),
        };
        setWorkouts((prev) => {
          const next = [localWorkout, ...prev];
          writeLocalJson(GUEST_WORKOUTS_KEY, next);
          return next;
        });
        return localWorkout;
      }

      const savedWorkout = await insertWorkoutWithExercises(userId, extracted);
      setWorkouts((prev) => [savedWorkout, ...prev]);
      return savedWorkout;
    },
    [userId]
  );

  // Sync guest workouts captured before sign-in
  const syncGuestWorkouts = useCallback(async () => {
    if (!userId || pendingGuestWorkouts.length === 0) return 0;
    setSyncError(null);

    const synced: Workout[] = [];
    const remaining: Workout[] = [];

    for (const gw of pendingGuestWorkouts) {
      try {
        const inserted = await insertWorkoutWithExercises(userId, {
          title: gw.title,
          modality: gw.modality,
          estimated_minutes: gw.estimated_minutes,
          source_url: gw.source_url,
          exercises: gw.exercises.map(({ id: _id, last_log: _ll, ...rest }) => {
            void _id;
            void _ll;
            return rest;
          }),
        });
        synced.push(inserted);
      } catch {
        remaining.push(gw);
      }
    }

    writeLocalJson(GUEST_WORKOUTS_KEY, remaining);
    setPendingGuestWorkouts(remaining);

    if (synced.length > 0) {
      setWorkouts((prev) => [...synced, ...prev]);
    }
    if (remaining.length > 0) {
      setSyncError(
        `Synced ${synced.length} workout(s), but ${remaining.length} failed to upload.`
      );
    }

    return synced.length;
  }, [pendingGuestWorkouts, userId]);

  const discardGuestWorkouts = useCallback(() => {
    writeLocalJson<Workout[]>(GUEST_WORKOUTS_KEY, []);
    setPendingGuestWorkouts([]);
  }, []);

  // 3a. Local-only state update for responsive typing & session checkboxes
  const updateExerciseLocal = useCallback(
    (workoutId: string, updated: Exercise) => {
      setWorkouts((prev) => {
        const next = prev.map((w) =>
          w.id !== workoutId
            ? w
            : {
                ...w,
                exercises: w.exercises.map((ex) =>
                  ex.id === updated.id ? updated : ex
                ),
              }
        );
        if (!userId) {
          writeLocalJson(GUEST_WORKOUTS_KEY, next);
        }
        return next;
      });

      const drafts = readLocalJson<Record<string, SessionDraft>>(
        SESSION_DRAFTS_KEY,
        {}
      );
      if (updated.completed || updated.session_notes) {
        drafts[updated.id] = {
          completed: updated.completed,
          session_notes: updated.session_notes,
        };
      } else {
        delete drafts[updated.id];
      }
      writeLocalJson(SESSION_DRAFTS_KEY, drafts);
    },
    [userId]
  );

  // 3b. Persist prescription / link / swap edits to Supabase (on blur, save, or swap)
  const persistExercise = useCallback(
    async (workoutId: string, updated: Exercise) => {
      const previousWorkouts = workoutsRef.current;
      updateExerciseLocal(workoutId, updated);

      if (!userId) return;

      const { error } = await supabase
        .from("exercises")
        .update({
          name: updated.name,
          modality: updated.modality,
          movement_pattern: updated.movement_pattern,
          equipment_required: updated.equipment_required,
          sets: updated.sets,
          reps: updated.reps,
          weight_target: updated.weight_target ?? "",
          rest_seconds: updated.rest_seconds,
          rpe: updated.rpe ?? "",
          form_cues: updated.form_cues,
          youtube_url: updated.youtube_url,
        })
        .eq("id", updated.id)
        .eq("user_id", userId);

      if (error) {
        setWorkouts(previousWorkouts);
        setSyncError(`Failed to save "${updated.name}": ${error.message}`);
      } else {
        setSyncError(null);
      }
    },
    [updateExerciseLocal, userId]
  );

  // 4a. Finish & log set-by-set active workout session
  const finishActiveSession = useCallback(
    async (
      workoutId: string,
      completed: CompletedExercisePayload[]
    ): Promise<number> => {
      if (completed.length === 0) return 0;

      setSyncError(null);
      const nowIso = new Date().toISOString();

      const summarized = completed.map(({ exercise, setsCompleted, notes }) => {
        const lastSet = setsCompleted[setsCompleted.length - 1];
        const loggedReps =
          setsCompleted.map((s) => s.reps).every((r) => r === lastSet.reps)
            ? lastSet.reps
            : setsCompleted.map((s) => s.reps).join(", ");
        const loggedWeight = summarizeLoggedWeight(
          setsCompleted,
          exercise.weight_target
        );

        return {
          exerciseId: exercise.id,
          logged_sets: setsCompleted.length,
          logged_reps: loggedReps,
          logged_weight: loggedWeight,
          notes: notes.trim() || null,
        };
      });

      if (userId) {
        let sessionId: string | null = null;
        const { data: sessionRow, error: sessionErr } = await supabase
          .from("workout_sessions")
          .insert({
            user_id: userId,
            workout_id: workoutId,
            completed_exercises: summarized.length,
            completed_at: nowIso,
          })
          .select("id")
          .single();

        if (!sessionErr && sessionRow?.id) {
          sessionId = sessionRow.id;
        } else if (
          sessionErr &&
          sessionErr.code !== "42P01" &&
          sessionErr.code !== "PGRST205"
        ) {
          setSyncError(`Failed to record session: ${sessionErr.message}`);
          throw new Error(sessionErr.message);
        }

        const logPayloads = summarized.map((item) => ({
          user_id: userId,
          exercise_id: item.exerciseId,
          logged_sets: item.logged_sets,
          logged_reps: item.logged_reps,
          logged_weight: item.logged_weight,
          notes: item.notes,
          completed_at: nowIso,
          ...(sessionId ? { session_id: sessionId } : {}),
        }));

        const { error: logErr } = await supabase
          .from("exercise_logs")
          .insert(logPayloads);

        if (logErr) {
          setSyncError(`Failed to log exercises: ${logErr.message}`);
          throw new Error(logErr.message);
        }
      } else {
        const existingGuestLogs = readLocalJson<GuestLogSnapshot[]>(
          GUEST_LOGS_KEY,
          []
        );
        const newGuestLogs: GuestLogSnapshot[] = summarized.map((item) => ({
          exercise_id: item.exerciseId,
          logged_sets: item.logged_sets,
          logged_reps: item.logged_reps,
          logged_weight: item.logged_weight,
          notes: item.notes,
          completed_at: nowIso,
        }));
        writeLocalJson(GUEST_LOGS_KEY, [...newGuestLogs, ...existingGuestLogs]);
      }

      const nextDates = [nowIso, ...logDatesRef.current];
      logDatesRef.current = nextDates;
      setStreakDays(computeStreakDays(nextDates));

      const logById = new Map(summarized.map((s) => [s.exerciseId, s]));
      setWorkouts((prev) => {
        const next = prev.map((w) =>
          w.id !== workoutId
            ? w
            : {
                ...w,
                exercises: w.exercises.map((ex) => {
                  const item = logById.get(ex.id);
                  if (!item) return ex;
                  const freshLog: ExerciseLastLog = {
                    logged_sets: item.logged_sets,
                    logged_reps: item.logged_reps,
                    logged_weight: item.logged_weight,
                    completed_at: nowIso,
                  };
                  return {
                    ...ex,
                    completed: false,
                    session_notes: "",
                    last_log: freshLog,
                  };
                }),
              }
        );
        if (!userId) {
          writeLocalJson(GUEST_WORKOUTS_KEY, next);
        }
        return next;
      });

      return summarized.length;
    },
    [userId]
  );

  // 4b. Legacy card-level finish helper (delegates to same log & streak math)
  const finishWorkoutSession = useCallback(
    async (workoutId: string): Promise<number> => {
      const targetWorkout = workoutsRef.current.find((w) => w.id === workoutId);
      if (!targetWorkout) return 0;

      const completed = targetWorkout.exercises
        .filter((ex) => ex.completed)
        .map((ex) => ({
          exercise: ex,
          setsCompleted: Array.from(
            { length: Math.max(1, ex.sets || 3) },
            (_, idx) => ({
              setNumber: idx + 1,
              weight: ex.weight_target || "",
              reps: ex.reps || "8-12",
              done: true,
            })
          ),
          notes: ex.session_notes || "",
        }));

      return finishActiveSession(workoutId, completed);
    },
    [finishActiveSession]
  );

  // 5. Toggle equipment availability in pantry (persisted for both guests and signed-in users)
  const toggleEquipment = useCallback(
    async (equipmentName: string) => {
      const previous = availableEquipment;
      const currentlyActive = previous.includes(equipmentName);
      const nextActive = !currentlyActive;
      const nextList = nextActive
        ? [...previous, equipmentName]
        : previous.filter((item) => item !== equipmentName);

      setAvailableEquipment(nextList);

      if (!userId) {
        writeLocalJson(GUEST_EQUIPMENT_KEY, nextList);
        return;
      }

      const { error } = await supabase.from("user_equipment").upsert(
        {
          user_id: userId,
          equipment_name: equipmentName,
          is_available: nextActive,
        },
        { onConflict: "user_id,equipment_name" }
      );

      if (error) {
        setAvailableEquipment(previous);
        setSyncError(`Failed to update equipment: ${error.message}`);
      } else {
        setSyncError(null);
      }
    },
    [availableEquipment, userId]
  );

  // 6. Delete a workout (cascades to exercises & logs in Supabase)
  const deleteWorkout = useCallback(
    async (workoutId: string) => {
      const previousWorkouts = workoutsRef.current;
      setWorkouts((prev) => {
        const next = prev.filter((w) => w.id !== workoutId);
        if (!userId) {
          writeLocalJson(GUEST_WORKOUTS_KEY, next);
        }
        return next;
      });

      if (!userId) return;

      const { error } = await supabase
        .from("workouts")
        .delete()
        .eq("id", workoutId)
        .eq("user_id", userId);

      if (error) {
        setWorkouts(previousWorkouts);
        setSyncError(`Failed to delete workout: ${error.message}`);
        throw new Error(error.message);
      }
    },
    [userId]
  );

  // 7. Manually add a custom exercise to an existing workout
  const addExercise = useCallback(
    async (workoutId: string, exercise: Omit<Exercise, "id">) => {
      const targetWorkout = workoutsRef.current.find((w) => w.id === workoutId);
      const nextOrder = targetWorkout ? targetWorkout.exercises.length : 0;

      if (!userId) {
        const localEx: Exercise = {
          ...exercise,
          id: crypto.randomUUID(),
          last_log: null,
        };
        setWorkouts((prev) => {
          const next = prev.map((w) =>
            w.id !== workoutId
              ? w
              : { ...w, exercises: [...w.exercises, localEx] }
          );
          writeLocalJson(GUEST_WORKOUTS_KEY, next);
          return next;
        });
        return localEx;
      }

      const { data, error } = await supabase
        .from("exercises")
        .insert({
          user_id: userId,
          workout_id: workoutId,
          name: exercise.name,
          modality: exercise.modality,
          movement_pattern: exercise.movement_pattern,
          equipment_required: exercise.equipment_required,
          sets: exercise.sets,
          reps: exercise.reps,
          weight_target: exercise.weight_target ?? "",
          rest_seconds: exercise.rest_seconds,
          rpe: exercise.rpe ?? "",
          form_cues: exercise.form_cues,
          youtube_url: exercise.youtube_url,
          sort_order: nextOrder,
        })
        .select()
        .single();

      if (error || !data) {
        throw new Error(error?.message || "Failed to add exercise");
      }

      const savedEx: Exercise = { ...data, last_log: null };
      setWorkouts((prev) =>
        prev.map((w) =>
          w.id !== workoutId
            ? w
            : { ...w, exercises: [...w.exercises, savedEx] }
        )
      );
      return savedEx;
    },
    [userId]
  );

  return {
    userId,
    workouts,
    availableEquipment,
    loadingData,
    syncError,
    clearSyncError,
    pendingGuestWorkouts,
    streakDays,
    syncGuestWorkouts,
    discardGuestWorkouts,
    saveWorkout,
    updateExerciseLocal,
    persistExercise,
    finishActiveSession,
    finishWorkoutSession,
    toggleEquipment,
    deleteWorkout,
    addExercise,
  };
}
