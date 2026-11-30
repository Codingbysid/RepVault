"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Exercise,
  ALL_MODALITIES,
  DEFAULT_EQUIPMENT,
} from "@/types/workout";
import { useWorkouts } from "@/hooks/useWorkouts";
import ExerciseCard from "@/components/ExerciseCard";
import AuthButton from "@/components/AuthButton";
import { Link2, Upload, Dumbbell, Loader2 } from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export default function HomePage() {
  const [urlInput, setUrlInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [selectedModality, setSelectedModality] = useState("All");
  const {
    workouts,
    availableEquipment,
    saveWorkout,
    updateExercise,
    toggleEquipment,
  } = useWorkouts();

  const handledShareRef = useRef(false);

  useEffect(() => {
    if (handledShareRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const importUrl = params.get("importUrl");
    if (!importUrl) return;

    handledShareRef.current = true;
    setUrlInput(importUrl);

    // Clean URL bar without reloading
    window.history.replaceState({}, "", "/");

    // Auto-trigger extraction
    (async () => {
      setLoading(true);
      try {
        const res = await fetch(`${API_BASE}/api/extract/url`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: importUrl }),
        });
        if (!res.ok) throw new Error("Failed to extract shared workout");
        const data = await res.json();
        await saveWorkout({ ...data, source_url: importUrl });
        setUrlInput("");
      } catch (err) {
        alert(err instanceof Error ? err.message : "Error extracting shared URL");
      } finally {
        setLoading(false);
      }
    })();
  }, [saveWorkout]);

  const handleExtractUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/extract/url`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: urlInput }),
      });
      if (!res.ok) throw new Error("Failed to extract workout");
      const data = await res.json();
      await saveWorkout({ ...data, source_url: urlInput });
      setUrlInput("");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Error extracting URL");
    } finally {
      setLoading(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`${API_BASE}/api/extract/image`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) throw new Error("Image extraction failed");
      const data = await res.json();
      await saveWorkout({ ...data });
    } catch (err) {
      alert(err instanceof Error ? err.message : "Error extracting image");
    } finally {
      setLoading(false);
    }
  };

  const swapExercise = async (workoutId: string, exercise: Exercise) => {
    const res = await fetch(`${API_BASE}/api/swap`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        exercise,
        available_equipment: availableEquipment,
      }),
    });
    if (!res.ok) return alert("Swap failed");
    const swapped = await res.json();
    updateExercise(workoutId, { ...swapped, id: exercise.id });
  };

  const filteredWorkouts = workouts.filter(
    (w) =>
      selectedModality === "All" ||
      w.modality === selectedModality ||
      w.exercises.some((ex) => ex.modality === selectedModality)
  );

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 p-6 max-w-5xl mx-auto">
      <header className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Dumbbell className="h-6 w-6 text-indigo-400" />
            RepVault
          </h1>
          <p className="text-sm text-zinc-400">
            Turn Reels, Shorts, and screenshots into structured, gear-aware workouts.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            href="/history"
            className="rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white"
          >
            History
          </Link>
          <Link
            href="/builder"
            className="rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            + Routine Builder
          </Link>
          <AuthButton />
        </div>
      </header>

      {/* Ingestion Bar */}
      <section className="mb-6 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
        <form onSubmit={handleExtractUrl} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Link2 className="absolute left-3 top-3 h-4 w-4 text-zinc-500" />
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste Instagram Reel or YouTube Short URL..."
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2.5 pl-9 pr-4 text-sm text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Extract"}
          </button>
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2.5 text-sm font-medium hover:bg-zinc-700">
            <Upload className="h-4 w-4" />
            Screenshot
            <input
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              className="hidden"
            />
          </label>
        </form>
      </section>

      {/* Equipment Pantry */}
      <section className="mb-6">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
          My Equipment Pantry
        </h2>
        <div className="flex flex-wrap gap-2">
          {DEFAULT_EQUIPMENT.map((item) => {
            const active = availableEquipment.includes(item);
            return (
              <button
                key={item}
                onClick={() => toggleEquipment(item)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  active
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                    : "bg-zinc-900 text-zinc-500 border border-zinc-800 hover:text-zinc-300"
                }`}
              >
                {item}
              </button>
            );
          })}
        </div>
      </section>

      {/* Category Filter Tabs */}
      <section className="mb-6 flex gap-2 overflow-x-auto pb-2">
        {ALL_MODALITIES.map((mod) => (
          <button
            key={mod}
            onClick={() => setSelectedModality(mod)}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              selectedModality === mod
                ? "bg-indigo-600 text-white"
                : "bg-zinc-900 text-zinc-400 hover:bg-zinc-800"
            }`}
          >
            {mod}
          </button>
        ))}
      </section>

      {/* Workout List */}
      <section className="space-y-8">
        {filteredWorkouts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-800 p-12 text-center text-sm text-zinc-500">
            Paste a Reel URL or upload a workout screenshot above to build your library.
          </div>
        ) : (
          filteredWorkouts.map((workout) => (
            <div key={workout.id} className="space-y-3">
              <div className="flex items-baseline justify-between">
                <h2 className="text-lg font-semibold text-zinc-100">
                  {workout.title}
                </h2>
                <span className="text-xs text-zinc-400">
                  {workout.modality} • ~{workout.estimated_minutes} min
                </span>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {workout.exercises.map((ex) => (
                  <ExerciseCard
                    key={ex.id}
                    exercise={ex}
                    availableEquipment={availableEquipment}
                    onUpdate={(updated) => updateExercise(workout.id, updated)}
                    onSwap={(target) => swapExercise(workout.id, target)}
                  />
                ))}
              </div>
            </div>
          ))
        )}
      </section>
    </main>
  );
}
