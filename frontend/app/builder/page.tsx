"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { Exercise, ALL_MODALITIES } from "@/types/workout";
import {
  ArrowLeft,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Search,
  Save,
  Loader2,
  Dumbbell,
  RefreshCw,
  Undo2,
} from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

type DraftExercise = Omit<Exercise, "id"> & { draftId: string };

export default function RoutineBuilderPage() {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [library, setLibrary] = useState<Exercise[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [swappingId, setSwappingId] = useState<string | null>(null);
  const [swappingAll, setSwappingAll] = useState(false);
  const [swapHistory, setSwapHistory] = useState<DraftExercise[][]>([]);

  // Filters
  const [search, setSearch] = useState("");
  const [modalityFilter, setModalityFilter] = useState("All");
  const [availableEquipment, setAvailableEquipment] = useState<string[]>([]);
  const [onlyReadyWithGear, setOnlyReadyWithGear] = useState(false);

  // New Workout Draft State
  const [title, setTitle] = useState("");
  const [workoutModality, setWorkoutModality] = useState("Strength & Hypertrophy");
  const [estimatedMinutes, setEstimatedMinutes] = useState(45);
  const [draftExercises, setDraftExercises] = useState<DraftExercise[]>([]);

  useEffect(() => {
    let mounted = true;

    async function loadLibrary() {
      setLoading(true);
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!mounted) return;
      if (!user) {
        setLoading(false);
        return;
      }

      setUserId(user.id);

      const [exercisesRes, equipmentRes] = await Promise.all([
        supabase
          .from("exercises")
          .select("*")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("user_equipment")
          .select("equipment_name")
          .eq("user_id", user.id)
          .eq("is_available", true),
      ]);

      if (!mounted) return;

      if (!exercisesRes.error && exercisesRes.data) {
        const seen = new Set<string>();
        const unique: Exercise[] = [];
        for (const ex of exercisesRes.data) {
          const key = ex.name.trim().toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            unique.push(ex);
          }
        }
        setLibrary(unique);
      }

      if (!equipmentRes.error && equipmentRes.data) {
        setAvailableEquipment(equipmentRes.data.map((e) => e.equipment_name));
      }

      setLoading(false);
    }

    loadLibrary();
    return () => {
      mounted = false;
    };
  }, []);

  const availableSet = useMemo(
    () => new Set(availableEquipment.map((eq) => eq.trim().toLowerCase())),
    [availableEquipment]
  );

  const hasRequiredGear = useCallback(
    (ex: Pick<Exercise, "equipment_required">) => {
      if (!ex.equipment_required || ex.equipment_required.length === 0) return true;
      return ex.equipment_required.every((eq) => {
        const normalized = eq.trim().toLowerCase();
        return normalized === "bodyweight" || availableSet.has(normalized);
      });
    },
    [availableSet]
  );

  const missingGearDrafts = useMemo(
    () => draftExercises.filter((ex) => !hasRequiredGear(ex)),
    [draftExercises, hasRequiredGear]
  );

  const filteredLibrary = useMemo(() => {
    return library.filter((ex) => {
      const matchesModality =
        modalityFilter === "All" || ex.modality === modalityFilter;
      const matchesSearch =
        !search.trim() ||
        ex.name.toLowerCase().includes(search.toLowerCase()) ||
        ex.movement_pattern.toLowerCase().includes(search.toLowerCase());
      const matchesGear = !onlyReadyWithGear || hasRequiredGear(ex);
      return matchesModality && matchesSearch && matchesGear;
    });
  }, [library, modalityFilter, search, onlyReadyWithGear, hasRequiredGear]);

  const addToDraft = (ex: Exercise) => {
    const { id: _ignored, ...rest } = ex;
    void _ignored;
    setDraftExercises((prev) => [
      ...prev,
      { ...rest, draftId: crypto.randomUUID() },
    ]);
  };

  const removeFromDraft = (draftId: string) => {
    setDraftExercises((prev) => prev.filter((ex) => ex.draftId !== draftId));
  };

  const moveExercise = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= draftExercises.length) return;
    setDraftExercises((prev) => {
      const copy = [...prev];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
  };

  const updateDraftField = <K extends keyof DraftExercise>(
    draftId: string,
    field: K,
    value: DraftExercise[K]
  ) => {
    setDraftExercises((prev) =>
      prev.map((ex) => (ex.draftId === draftId ? { ...ex, [field]: value } : ex))
    );
  };

  const handleSwapDraftExercise = async (target: DraftExercise) => {
    setSwappingId(target.draftId);
    try {
      const { draftId, ...exercisePayload } = target;
      const res = await fetch(`${API_BASE}/api/swap`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exercise: exercisePayload,
          available_equipment: availableEquipment,
        }),
      });

      if (!res.ok) throw new Error("Swap request failed");
      const swapped: Omit<Exercise, "id"> = await res.json();

      setSwapHistory((history) => [...history, draftExercises]);
      setDraftExercises((prev) =>
        prev.map((ex) =>
          ex.draftId === draftId ? { ...swapped, draftId } : ex
        )
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to swap exercise");
    } finally {
      setSwappingId(null);
    }
  };

  const handleSwapAllMissingGear = async () => {
    if (missingGearDrafts.length === 0) return;

    setSwappingAll(true);
    try {
      const results = await Promise.allSettled(
        missingGearDrafts.map(async (target) => {
          const { draftId, ...exercisePayload } = target;
          const res = await fetch(`${API_BASE}/api/swap`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              exercise: exercisePayload,
              available_equipment: availableEquipment,
            }),
          });

          if (!res.ok) throw new Error(`Swap failed for ${target.name}`);
          const swapped: Omit<Exercise, "id"> = await res.json();
          return { draftId, swapped };
        })
      );

      const swappedById = new Map<string, Omit<Exercise, "id">>();
      let failedCount = 0;

      for (const result of results) {
        if (result.status === "fulfilled") {
          swappedById.set(result.value.draftId, result.value.swapped);
        } else {
          failedCount += 1;
        }
      }

      if (swappedById.size > 0) {
        setSwapHistory((history) => [...history, draftExercises]);
        setDraftExercises((prev) =>
          prev.map((ex) => {
            const replacement = swappedById.get(ex.draftId);
            return replacement ? { ...replacement, draftId: ex.draftId } : ex;
          })
        );
      }

      if (failedCount > 0) {
        alert(
          `Swapped ${swappedById.size} exercise(s), but ${failedCount} failed. Try swapping the remaining items individually.`
        );
      }
    } finally {
      setSwappingAll(false);
    }
  };

  const handleUndoSwap = () => {
    if (swapHistory.length === 0) return;
    const previousSnapshot = swapHistory[swapHistory.length - 1];
    setDraftExercises(previousSnapshot);
    setSwapHistory((prev) => prev.slice(0, -1));
  };

  const handleSaveRoutine = async () => {
    if (!userId) return alert("Sign in to save routines to Supabase.");
    if (!title.trim()) return alert("Give your routine a title.");
    if (draftExercises.length === 0) return alert("Add at least one exercise.");

    setSaving(true);
    try {
      const { data: workoutRow, error: wErr } = await supabase
        .from("workouts")
        .insert({
          user_id: userId,
          title: title.trim(),
          modality: workoutModality,
          estimated_minutes: estimatedMinutes,
          source_url: null,
        })
        .select()
        .single();

      if (wErr || !workoutRow) throw new Error(wErr?.message || "Workout insert failed");

      const payloads = draftExercises.map((ex, idx) => ({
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

      const { error: eErr } = await supabase.from("exercises").insert(payloads);
      if (eErr) throw new Error(eErr.message);

      router.push("/");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to save routine");
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 p-6 max-w-6xl mx-auto">
      {/* Header */}
      <header className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="rounded-lg border border-zinc-800 bg-zinc-900 p-2 text-zinc-400 hover:text-zinc-100"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-xl font-bold flex items-center gap-2">
              <Dumbbell className="h-5 w-5 text-indigo-400" />
              Routine Builder
            </h1>
            <p className="text-xs text-zinc-400">
              Pick saved exercises from your library to assemble a custom session.
            </p>
          </div>
        </div>
      </header>

      {!userId && !loading && (
        <div className="mb-6 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
          No active Supabase session detected. Sign in to load your saved exercise library and persist routines.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column: Exercise Library Picker */}
        <section className="lg:col-span-5 flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-zinc-200">
              Saved Exercise Library ({filteredLibrary.length})
            </h2>
            <button
              type="button"
              onClick={() => setOnlyReadyWithGear((prev) => !prev)}
              className={`rounded-full px-3 py-1 text-[11px] font-medium border transition ${
                onlyReadyWithGear
                  ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                  : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {onlyReadyWithGear ? "✓ Ready with My Gear" : "Ready with My Gear"}
            </button>
          </div>

          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search exercise or movement..."
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-2 pl-9 pr-3 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {ALL_MODALITIES.map((mod) => (
              <button
                key={mod}
                onClick={() => setModalityFilter(mod)}
                className={`whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                  modalityFilter === mod
                    ? "bg-indigo-600 text-white"
                    : "bg-zinc-950 text-zinc-400 hover:bg-zinc-800"
                }`}
              >
                {mod}
              </button>
            ))}
          </div>

          <div className="mt-1 max-h-[60vh] space-y-2 overflow-y-auto pr-1">
            {loading ? (
              <div className="flex items-center justify-center py-10 text-zinc-500">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
            ) : filteredLibrary.length === 0 ? (
              <p className="py-8 text-center text-xs text-zinc-500">
                No matching exercises found.
              </p>
            ) : (
              filteredLibrary.map((ex) => (
                <div
                  key={ex.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-medium text-zinc-100">
                        {ex.name}
                      </p>
                      {!hasRequiredGear(ex) && (
                        <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                          Missing gear
                        </span>
                      )}
                    </div>
                    <p className="truncate text-[11px] text-zinc-400">
                      {ex.movement_pattern} • {ex.equipment_required.join(", ") || "Bodyweight"}
                    </p>
                  </div>
                  <button
                    onClick={() => addToDraft(ex)}
                    className="shrink-0 rounded-lg bg-zinc-800 p-1.5 text-zinc-200 hover:bg-indigo-600 hover:text-white transition"
                    title="Add to routine"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Right Column: Routine Assembler */}
        <section className="lg:col-span-7 flex flex-col gap-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="sm:col-span-3 flex flex-col gap-1 text-xs">
              <span className="text-zinc-400">Routine Title</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Explosive Lower Body + Hip Mobility"
                className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-indigo-500 focus:outline-none"
              />
            </label>

            <label className="sm:col-span-2 flex flex-col gap-1 text-xs">
              <span className="text-zinc-400">Primary Modality</span>
              <select
                value={workoutModality}
                onChange={(e) => setWorkoutModality(e.target.value)}
                className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
              >
                {ALL_MODALITIES.filter((m) => m !== "All").map((mod) => (
                  <option key={mod} value={mod}>
                    {mod}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs">
              <span className="text-zinc-400">Est. Minutes</span>
              <input
                type="number"
                min={5}
                step={5}
                value={estimatedMinutes}
                onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
              />
            </label>
          </div>

          {/* Selected Exercises List */}
          <div className="flex-1 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Selected Exercises ({draftExercises.length})
              </h2>
              <div className="flex items-center gap-2">
                {swapHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={handleUndoSwap}
                    disabled={swappingAll || swappingId !== null}
                    className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50 transition"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    Undo Swap
                  </button>
                )}
                {missingGearDrafts.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSwapAllMissingGear}
                    disabled={swappingAll || swappingId !== null}
                    className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-medium text-zinc-950 hover:bg-amber-400 disabled:opacity-50 transition"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${swappingAll ? "animate-spin" : ""}`}
                    />
                    {swappingAll
                      ? `Swapping ${missingGearDrafts.length}...`
                      : `Swap All Missing Gear (${missingGearDrafts.length})`}
                  </button>
                )}
              </div>
            </div>

            {draftExercises.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-800 p-10 text-center text-xs text-zinc-500">
                Click <span className="text-zinc-300 font-medium">+</span> on exercises from the left to build your workout.
              </div>
            ) : (
              draftExercises.map((ex, idx) => {
                const missingGear = !hasRequiredGear(ex);
                const isSwapping = swappingId === ex.draftId || (swappingAll && missingGear);

                return (
                  <div
                    key={ex.draftId}
                    className={`rounded-xl border p-3 space-y-2.5 ${
                      missingGear
                        ? "border-amber-500/40 bg-amber-950/10"
                        : "border-zinc-800 bg-zinc-950/80"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-mono text-zinc-500">
                          {idx + 1}.
                        </span>
                        <span className="truncate text-sm font-medium text-zinc-100">
                          {ex.name}
                        </span>
                        {missingGear && (
                          <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                            Missing gear
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        {missingGear && (
                          <button
                            type="button"
                            onClick={() => handleSwapDraftExercise(ex)}
                            disabled={isSwapping}
                            className="mr-1 flex items-center gap-1 rounded-lg bg-amber-500 px-2 py-1 text-[11px] font-medium text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`h-3 w-3 ${isSwapping ? "animate-spin" : ""}`}
                            />
                            {isSwapping ? "Swapping..." : "Smart Swap"}
                          </button>
                        )}
                        <button
                          onClick={() => moveExercise(idx, -1)}
                          disabled={idx === 0}
                          className="rounded p-1 text-zinc-400 hover:bg-zinc-800 disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => moveExercise(idx, 1)}
                          disabled={idx === draftExercises.length - 1}
                          className="rounded p-1 text-zinc-400 hover:bg-zinc-800 disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => removeFromDraft(ex.draftId)}
                          className="rounded p-1 text-zinc-400 hover:bg-red-500/20 hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] text-zinc-500">Sets</span>
                        <input
                          type="number"
                          min={1}
                          value={ex.sets}
                          onChange={(e) =>
                            updateDraftField(ex.draftId, "sets", Number(e.target.value))
                          }
                          className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-zinc-100"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] text-zinc-500">Reps / Time</span>
                        <input
                          type="text"
                          value={ex.reps}
                          onChange={(e) =>
                            updateDraftField(ex.draftId, "reps", e.target.value)
                          }
                          className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-zinc-100"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] text-zinc-500">Rest (s)</span>
                        <input
                          type="number"
                          step={15}
                          value={ex.rest_seconds}
                          onChange={(e) =>
                            updateDraftField(
                              ex.draftId,
                              "rest_seconds",
                              Number(e.target.value)
                            )
                          }
                          className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-zinc-100"
                        />
                      </label>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <button
            onClick={handleSaveRoutine}
            disabled={saving || draftExercises.length === 0}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Save Routine to Library
          </button>
        </section>
      </div>
    </main>
  );
}
