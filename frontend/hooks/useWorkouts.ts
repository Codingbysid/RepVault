"use client";

import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { Exercise, ExerciseLastLog, Workout } from "@/types/workout";

const DEFAULT_ACTIVE_EQUIPMENT = [
  "Bodyweight",
  "Dumbbells",
  "Barbell",
  "Bench",
  "Pull-up Bar",
];

export function useWorkouts() {
  const [userId, setUserId] = useState<string | null>(null);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [availableEquipment, setAvailableEquipment] = useState<string[]>(
    DEFAULT_ACTIVE_EQUIPMENT
  );
  const [loadingData, setLoadingData] = useState(true);

  // 1. Initial load: auth check + fetch workouts & equipment
  useEffect(() => {
    let mounted = true;

    async function init() {
      setLoadingData(true);
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!mounted) return;
      if (!user) {
        setUserId(null);
        setLoadingData(false);
        return;
      }

      setUserId(user.id);

      const [workoutsRes, equipmentRes, logsRes] = await Promise.all([
        supabase
          .from("workouts")
          .select("*, exercises(*)")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("user_equipment")
          .select("equipment_name, is_available")
          .eq("user_id", user.id)
          .eq("is_available", true),
        supabase
          .from("exercise_logs")
          .select("exercise_id, logged_sets, logged_reps, logged_weight, completed_at")
          .eq("user_id", user.id)
          .order("completed_at", { ascending: false }),
      ]);

      if (!mounted) return;

      // Keep only the most recent log per exercise_id
      const latestLogByExercise = new Map<string, ExerciseLastLog>();
      if (!logsRes.error && logsRes.data) {
        for (const row of logsRes.data) {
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

      if (!workoutsRes.error && workoutsRes.data) {
        const formatted: Workout[] = workoutsRes.data.map((w) => ({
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
        setWorkouts(formatted);
      }

      if (!equipmentRes.error && equipmentRes.data && equipmentRes.data.length > 0) {
        setAvailableEquipment(equipmentRes.data.map((e) => e.equipment_name));
      }

      setLoadingData(false);
    }

    init();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) init();
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // 2. Save a newly extracted workout + its exercises
  const saveWorkout = useCallback(
    async (
      extracted: Omit<Workout, "id" | "exercises"> & {
        exercises: Omit<Exercise, "id">[];
      }
    ) => {
      // Local-only fallback if user is not signed in yet
      if (!userId) {
        const localWorkout: Workout = {
          id: crypto.randomUUID(),
          ...extracted,
          exercises: extracted.exercises.map((ex) => ({
            ...ex,
            id: crypto.randomUUID(),
          })),
        };
        setWorkouts((prev) => [localWorkout, ...prev]);
        return localWorkout;
      }

      const { data: workoutRow, error: wErr } = await supabase
        .from("workouts")
        .insert({
          user_id: userId,
          title: extracted.title,
          source_url: extracted.source_url ?? null,
          modality: extracted.modality,
          estimated_minutes: extracted.estimated_minutes,
        })
        .select()
        .single();

      if (wErr || !workoutRow) throw new Error(wErr?.message || "Failed to save workout");

      const exercisePayloads = extracted.exercises.map((ex, idx) => ({
        user_id: userId,
        workout_id: workoutRow.id,
        name: ex.name,
        modality: ex.modality,
        movement_pattern: ex.movement_pattern,
        equipment_required: ex.equipment_required,
        sets: ex.sets,
        reps: ex.reps,
        weight_target: ex.weight_target ?? "",
        rest_seconds: ex.rest_seconds,
        rpe: ex.rpe ?? "",
        form_cues: ex.form_cues,
        youtube_url: ex.youtube_url,
        sort_order: idx,
      }));

      const { data: exerciseRows, error: eErr } = await supabase
        .from("exercises")
        .insert(exercisePayloads)
        .select();

      if (eErr || !exerciseRows) throw new Error(eErr?.message || "Failed to save exercises");

      const savedWorkout: Workout = {
        id: workoutRow.id,
        title: workoutRow.title,
        source_url: workoutRow.source_url,
        modality: workoutRow.modality,
        estimated_minutes: workoutRow.estimated_minutes,
        exercises: exerciseRows,
      };

      setWorkouts((prev) => [savedWorkout, ...prev]);
      return savedWorkout;
    },
    [userId]
  );

  // 3. Update an exercise (sets, reps, weight, YouTube URL, or swapped movement)
  const updateExercise = useCallback(
    async (workoutId: string, updated: Exercise) => {
      // Optimistic UI update
      setWorkouts((prev) =>
        prev.map((w) =>
          w.id !== workoutId
            ? w
            : {
                ...w,
                exercises: w.exercises.map((ex) =>
                  ex.id === updated.id ? updated : ex
                ),
              }
        )
      );

      if (!userId) return;

      await supabase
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

      // Log completion snapshot when checked off
      if (updated.completed) {
        const nowIso = new Date().toISOString();
        await supabase.from("exercise_logs").insert({
          user_id: userId,
          exercise_id: updated.id,
          logged_sets: updated.sets,
          logged_reps: updated.reps,
          logged_weight: updated.weight_target ?? "",
          notes: updated.session_notes?.trim() || null,
          completed_at: nowIso,
        });

        const freshLog: ExerciseLastLog = {
          logged_sets: updated.sets,
          logged_reps: updated.reps,
          logged_weight: updated.weight_target ?? "",
          completed_at: nowIso,
        };

        setWorkouts((prev) =>
          prev.map((w) =>
            w.id !== workoutId
              ? w
              : {
                  ...w,
                  exercises: w.exercises.map((ex) =>
                    ex.id === updated.id ? { ...ex, last_log: freshLog } : ex
                  ),
                }
          )
        );
      }
    },
    [userId]
  );

  // 4. Toggle equipment availability in pantry
  const toggleEquipment = useCallback(
    async (equipmentName: string) => {
      const currentlyActive = availableEquipment.includes(equipmentName);
      const nextActive = !currentlyActive;

      setAvailableEquipment((prev) =>
        nextActive
          ? [...prev, equipmentName]
          : prev.filter((item) => item !== equipmentName)
      );

      if (!userId) return;

      await supabase.from("user_equipment").upsert(
        {
          user_id: userId,
          equipment_name: equipmentName,
          is_available: nextActive,
        },
        { onConflict: "user_id,equipment_name" }
      );
    },
    [availableEquipment, userId]
  );

  // 5. Delete a workout (cascades to exercises & logs in Supabase)
  const deleteWorkout = useCallback(
    async (workoutId: string) => {
      const previousWorkouts = workouts;
      // Optimistic removal
      setWorkouts((prev) => prev.filter((w) => w.id !== workoutId));

      if (!userId) return;

      const { error } = await supabase
        .from("workouts")
        .delete()
        .eq("id", workoutId)
        .eq("user_id", userId);

      if (error) {
        // Roll back if Supabase delete fails
        setWorkouts(previousWorkouts);
        throw new Error(error.message);
      }
    },
    [userId, workouts]
  );

  // 6. Manually add a custom exercise to an existing workout
  const addExercise = useCallback(
    async (workoutId: string, exercise: Omit<Exercise, "id">) => {
      const targetWorkout = workouts.find((w) => w.id === workoutId);
      const nextOrder = targetWorkout ? targetWorkout.exercises.length : 0;

      // Local-only fallback if user is not signed in
      if (!userId) {
        const localEx: Exercise = {
          ...exercise,
          id: crypto.randomUUID(),
        };
        setWorkouts((prev) =>
          prev.map((w) =>
            w.id !== workoutId
              ? w
              : { ...w, exercises: [...w.exercises, localEx] }
          )
        );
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
    [userId, workouts]
  );

  return {
    userId,
    workouts,
    availableEquipment,
    loadingData,
    saveWorkout,
    updateExercise,
    toggleEquipment,
    deleteWorkout,
    addExercise,
  };
}
