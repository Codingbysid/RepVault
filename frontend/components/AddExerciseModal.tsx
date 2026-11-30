"use client";

import { useState } from "react";
import {
  Exercise,
  ALL_MODALITIES,
  DEFAULT_EQUIPMENT,
} from "@/types/workout";
import { X, Plus, Loader2, PlayCircle } from "lucide-react";

interface Props {
  workoutTitle: string;
  onClose: () => void;
  onSubmit: (exercise: Omit<Exercise, "id">) => Promise<void>;
}

const MOVEMENT_PATTERNS = [
  "Horizontal Push",
  "Vertical Push",
  "Horizontal Pull",
  "Vertical Pull",
  "Hinge / Posterior Chain",
  "Squat / Quad",
  "Single-Leg / Unilateral",
  "Carry / Anti-Rotation",
  "Hips & Ankles",
  "Shoulders & T-Spine",
  "Full Body",
];

export default function AddExerciseModal({
  workoutTitle,
  onClose,
  onSubmit,
}: Props) {
  const [name, setName] = useState("");
  const [modality, setModality] = useState("Strength & Hypertrophy");
  const [movementPattern, setMovementPattern] = useState("Full Body");
  const [equipment, setEquipment] = useState<string[]>(["Bodyweight"]);
  const [sets, setSets] = useState(3);
  const [reps, setReps] = useState("8-12");
  const [weightTarget, setWeightTarget] = useState("");
  const [restSeconds, setRestSeconds] = useState(60);
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [cuesText, setCuesText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleGear = (item: string) => {
    setEquipment((prev) =>
      prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) return;

    const finalYoutube =
      youtubeUrl.trim() ||
      `https://www.youtube.com/results?search_query=${encodeURIComponent(
        `${trimmedName} proper form tutorial`
      )}`;

    const formCues = cuesText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    setSaving(true);
    setError(null);
    try {
      await onSubmit({
        name: trimmedName,
        modality,
        movement_pattern: movementPattern,
        equipment_required: equipment.length > 0 ? equipment : ["Bodyweight"],
        sets,
        reps: reps.trim() || "8-12",
        weight_target: weightTarget.trim(),
        rest_seconds: restSeconds,
        rpe: "",
        form_cues: formCues,
        youtube_url: finalYoutube,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add exercise");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/35 p-4 backdrop-blur-xs">
      <div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-lg p-1 text-[#78716C] hover:bg-stone-100 hover:text-[#1C1917]"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>

        <h2 className="text-base font-semibold text-[#1C1917]">Add Exercise</h2>
        <p className="mt-0.5 text-xs text-[#78716C] truncate">
          Adding to <span className="font-medium text-[#1C1917]">{workoutTitle}</span>
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4 text-xs">
          {/* Exercise Name */}
          <label className="flex flex-col gap-1">
            <span className="font-medium text-[#78716C]">Exercise Name *</span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Single-Arm Landmine Press"
              className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-3 py-2 text-sm text-[#1C1917] placeholder:text-stone-400 focus:border-[#1C1917] focus:bg-white focus:outline-none"
            />
          </label>

          {/* Modality & Movement Pattern */}
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-medium text-[#78716C]">Modality</span>
              <select
                value={modality}
                onChange={(e) => setModality(e.target.value)}
                className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-2.5 py-2 text-xs text-[#1C1917] focus:border-[#1C1917] focus:bg-white focus:outline-none"
              >
                {ALL_MODALITIES.filter((m) => m !== "All").map((mod) => (
                  <option key={mod} value={mod}>
                    {mod}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-medium text-[#78716C]">Movement Pattern</span>
              <select
                value={movementPattern}
                onChange={(e) => setMovementPattern(e.target.value)}
                className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-2.5 py-2 text-xs text-[#1C1917] focus:border-[#1C1917] focus:bg-white focus:outline-none"
              >
                {MOVEMENT_PATTERNS.map((pat) => (
                  <option key={pat} value={pat}>
                    {pat}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Sets / Reps / Weight / Rest */}
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1">
              <span className="font-medium text-[#78716C]">Sets</span>
              <input
                type="number"
                min={1}
                value={sets}
                onChange={(e) => setSets(Number(e.target.value))}
                className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-2.5 py-1.5 font-mono font-semibold tabular-nums text-[#1C1917]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-[#78716C]">Reps / Time</span>
              <input
                type="text"
                value={reps}
                onChange={(e) => setReps(e.target.value)}
                placeholder="8-12"
                className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-2.5 py-1.5 font-mono font-semibold tabular-nums text-[#1C1917]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-[#78716C]">Weight</span>
              <input
                type="text"
                value={weightTarget}
                onChange={(e) => setWeightTarget(e.target.value)}
                placeholder="BW / kg"
                className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-2.5 py-1.5 font-mono font-semibold tabular-nums text-[#1C1917] placeholder:font-sans placeholder:font-normal placeholder:text-stone-400"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-[#78716C]">Rest (s)</span>
              <input
                type="number"
                step={15}
                value={restSeconds}
                onChange={(e) => setRestSeconds(Number(e.target.value))}
                className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-2.5 py-1.5 font-mono font-semibold tabular-nums text-[#1C1917]"
              />
            </label>
          </div>

          {/* Equipment Required */}
          <div>
            <span className="block font-medium text-[#78716C] mb-1.5">
              Equipment Required
            </span>
            <div className="flex flex-wrap gap-1.5">
              {DEFAULT_EQUIPMENT.map((item) => {
                const active = equipment.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleGear(item)}
                    className={`rounded-full px-3 py-1 text-[11px] font-medium border transition active:scale-[0.98] ${
                      active
                        ? "border-emerald-200 bg-[#ECFDF5] text-[#047857]"
                        : "border-stone-200 bg-[#FAF9F6] text-[#78716C] hover:text-[#1C1917]"
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          {/* YouTube Link */}
          <label className="flex flex-col gap-1">
            <span className="font-medium text-[#78716C] flex items-center gap-1.5">
              <PlayCircle className="h-3.5 w-3.5 text-red-600" />
              YouTube Tutorial URL (optional — auto-searches if blank)
            </span>
            <input
              type="url"
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-3 py-2 text-xs text-[#1C1917] placeholder:text-stone-400 focus:border-[#1C1917] focus:bg-white focus:outline-none"
            />
          </label>

          {/* Form Cues */}
          <label className="flex flex-col gap-1">
            <span className="font-medium text-[#78716C]">
              Form Cues (one per line)
            </span>
            <textarea
              rows={3}
              value={cuesText}
              onChange={(e) => setCuesText(e.target.value)}
              placeholder={"Brace core before pressing\nControl the eccentric for 2 seconds"}
              className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-3 py-2 text-xs text-[#1C1917] placeholder:text-stone-400 focus:border-[#1C1917] focus:bg-white focus:outline-none"
            />
          </label>

          {error && <p className="text-xs text-red-600">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-stone-200 bg-white px-4 py-2 text-xs font-medium text-[#78716C] hover:bg-stone-50 hover:text-[#1C1917] active:scale-[0.98] transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-4 py-2 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-50 active:scale-[0.98] transition"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              Add Exercise
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
