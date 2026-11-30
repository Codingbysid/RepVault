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
      alert(err instanceof Error ? err.message : "Failed to add exercise");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>

        <h2 className="text-base font-semibold text-zinc-100">Add Exercise</h2>
        <p className="mt-0.5 text-xs text-zinc-400 truncate">
          Adding to <span className="text-zinc-200">{workoutTitle}</span>
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4 text-xs">
          {/* Exercise Name */}
          <label className="flex flex-col gap-1">
            <span className="text-zinc-400">Exercise Name *</span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Single-Arm Landmine Press"
              className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
          </label>

          {/* Modality & Movement Pattern */}
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Modality</span>
              <select
                value={modality}
                onChange={(e) => setModality(e.target.value)}
                className="rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs text-zinc-100"
              >
                {ALL_MODALITIES.filter((m) => m !== "All").map((mod) => (
                  <option key={mod} value={mod}>
                    {mod}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Movement Pattern</span>
              <select
                value={movementPattern}
                onChange={(e) => setMovementPattern(e.target.value)}
                className="rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs text-zinc-100"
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
              <span className="text-zinc-400">Sets</span>
              <input
                type="number"
                min={1}
                value={sets}
                onChange={(e) => setSets(Number(e.target.value))}
                className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-100"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Reps / Time</span>
              <input
                type="text"
                value={reps}
                onChange={(e) => setReps(e.target.value)}
                placeholder="8-12"
                className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-100"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Weight</span>
              <input
                type="text"
                value={weightTarget}
                onChange={(e) => setWeightTarget(e.target.value)}
                placeholder="BW / kg"
                className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-100"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Rest (s)</span>
              <input
                type="number"
                step={15}
                value={restSeconds}
                onChange={(e) => setRestSeconds(Number(e.target.value))}
                className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-100"
              />
            </label>
          </div>

          {/* Equipment Required */}
          <div>
            <span className="block text-zinc-400 mb-1.5">Equipment Required</span>
            <div className="flex flex-wrap gap-1.5">
              {DEFAULT_EQUIPMENT.map((item) => {
                const active = equipment.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleGear(item)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium border transition ${
                      active
                        ? "border-indigo-500/50 bg-indigo-500/20 text-indigo-300"
                        : "border-zinc-800 bg-zinc-950 text-zinc-500 hover:text-zinc-300"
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
            <span className="text-zinc-400 flex items-center gap-1.5">
              <PlayCircle className="h-3.5 w-3.5 text-red-400" />
              YouTube Tutorial URL (optional — auto-searches if blank)
            </span>
            <input
              type="url"
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
          </label>

          {/* Form Cues */}
          <label className="flex flex-col gap-1">
            <span className="text-zinc-400">Form Cues (one per line)</span>
            <textarea
              rows={3}
              value={cuesText}
              onChange={(e) => setCuesText(e.target.value)}
              placeholder={"Brace core before pressing\nControl the eccentric for 2 seconds"}
              className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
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
