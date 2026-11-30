"use client";

import { Workout } from "@/types/workout";

export interface Suggestion {
  badge: string;
  workout: Workout;
  subtitle: string;
}

interface Props {
  suggestion: Suggestion;
  onStart: (workoutId: string) => void;
}

export default function SuggestedTodayCard({ suggestion, onStart }: Props) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-[#ECFDF5]/80 px-4 py-3">
      <div className="min-w-0">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#047857]">
          {suggestion.badge}
        </span>
        <p className="truncate text-sm font-bold text-[#1C1917]">
          {suggestion.workout.title}
        </p>
        <p className="text-xs text-[#78716C]">
          {suggestion.subtitle} ·{" "}
          {suggestion.workout.exercises.length} exercises
        </p>
      </div>
      <button
        type="button"
        onClick={() => onStart(suggestion.workout.id)}
        className="shrink-0 rounded-xl bg-[#1C1917] px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800 active:scale-[0.98] transition"
      >
        Start Session
      </button>
    </div>
  );
}
