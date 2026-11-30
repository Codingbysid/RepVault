import { supabase } from "@/lib/supabase";
import { Exercise, Workout } from "@/types/workout";

export type NewWorkoutInput = Omit<Workout, "id" | "exercises"> & {
  exercises: Omit<Exercise, "id">[];
};

/**
 * Shared Supabase insert path for saving a workout and its exercises.
 * Used by both useWorkouts and Routine Builder.
 */
export async function insertWorkoutWithExercises(
  userId: string,
  input: NewWorkoutInput
): Promise<Workout> {
  const { data: workoutRow, error: wErr } = await supabase
    .from("workouts")
    .insert({
      user_id: userId,
      title: input.title,
      source_url: input.source_url ?? null,
      modality: input.modality,
      estimated_minutes: input.estimated_minutes,
    })
    .select()
    .single();

  if (wErr || !workoutRow) {
    throw new Error(wErr?.message || "Failed to save workout");
  }

  const exercisePayloads = input.exercises.map((ex, idx) => ({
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

  if (eErr || !exerciseRows) {
    // Clean up orphaned workout row if exercises insert fails
    await supabase
      .from("workouts")
      .delete()
      .eq("id", workoutRow.id)
      .eq("user_id", userId);
    throw new Error(eErr?.message || "Failed to save exercises");
  }

  return {
    id: workoutRow.id,
    title: workoutRow.title,
    source_url: workoutRow.source_url,
    modality: workoutRow.modality,
    estimated_minutes: workoutRow.estimated_minutes,
    exercises: (exerciseRows as Exercise[]).map((ex) => ({
      ...ex,
      last_log: ex.last_log ?? null,
    })),
  };
}
