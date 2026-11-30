"use client";

import { Workout } from "@/types/workout";
import { getMissingGear } from "@/lib/equipment";
import { Clock, Play, Plus, Trash2 } from "lucide-react";

interface Props {
  workout: Workout;
  availableEquipment: string[];
  confirmDeleteId: string | null;
  deletingId: string | null;
  onStart: (workoutId: string) => void;
  onAddExercise: (workout: Workout) => void;
  onRequestDelete: (workoutId: string) => void;
  onCancelDelete: () => void;
  onConfirmDelete: (workoutId: string) => void;
}

export default function WorkoutSummaryCard({
  workout,
  availableEquipment,
  confirmDeleteId,
  deletingId,
  onStart,
  onAddExercise,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: Props) {
  const missingCount = workout.exercises.filter(
    (ex) => getMissingGear(ex.equipment_required, availableEquipment).length > 0
  ).length;

  return (
    <article
            className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]"
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold tracking-tight text-[#1C1917]">
              {workout.title}
            </h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#78716C]">
              <span className="rounded-md border border-stone-200 bg-[#FAF9F6] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#1C1917]">
                {workout.modality}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />~
                {workout.estimated_minutes} min
              </span>
              <span>
                {workout.exercises.length} exercise
                {workout.exercises.length === 1 ? "" : "s"}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onStart(workout.id)}
            className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#1C1917] px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800 active:scale-[0.98] transition"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            Start
          </button>
        </div>

        {/* Compact exercise preview */}
        <div className="mt-3.5 flex flex-wrap gap-1.5">
          {workout.exercises.slice(0, 4).map((ex) => (
            <span
              key={ex.id}
              className="rounded-md border border-stone-200/80 bg-[#FAF9F6] px-2 py-0.5 text-[11px] text-[#78716C]"
            >
              {ex.name}
            </span>
          ))}
          {workout.exercises.length > 4 && (
            <span className="px-1 py-0.5 text-[11px] text-[#78716C]">
              +{workout.exercises.length - 4} more
            </span>
          )}
        </div>

        {missingCount > 0 && (
          <p className="mt-2.5 text-[11px] font-medium text-[#92400E]">
            {missingCount} movement
            {missingCount === 1 ? "" : "s"} can be swapped inside session
          </p>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3">
        <button
          type="button"
          onClick={() => onAddExercise(workout)}
          className="flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1917] hover:bg-stone-50 active:scale-[0.98] transition"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Exercise
        </button>

        {confirmDeleteId === workout.id ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onConfirmDelete(workout.id)}
              disabled={deletingId === workout.id}
              className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              {deletingId === workout.id
                ? "Deleting..."
                : "Confirm"}
            </button>
            <button
              type="button"
              onClick={onCancelDelete}
              disabled={deletingId === workout.id}
              className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#78716C]"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onRequestDelete(workout.id)}
            className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 transition"
            title="Delete workout"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
        )}
      </div>
    </article>
  );
}
