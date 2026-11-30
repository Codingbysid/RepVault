"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { fetchUserEquipment, hasRequiredGear } from "@/lib/equipment";
import { insertWorkoutWithExercises } from "@/lib/workouts-db";
import { apiFetch } from "@/lib/api";
import { Exercise, ALL_MODALITIES } from "@/types/workout";
import TopNav from "@/components/TopNav";
import BottomNav from "@/components/BottomNav";
import Toast, { ToastTone } from "@/components/Toast";
import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Search,
  Save,
  Dumbbell,
  RefreshCw,
  Undo2,
  Zap,
  Sparkles,
  Loader2,
  GripVertical,
} from "lucide-react";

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
  const [toast, setToast] = useState<{
    message: string;
    tone: ToastTone;
  } | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [modalityFilter, setModalityFilter] = useState("All");
  const [availableEquipment, setAvailableEquipment] = useState<string[]>([
    "Bodyweight",
  ]);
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

      try {
        const [exercisesRes, equipmentList] = await Promise.all([
          supabase
            .from("exercises")
            .select("*")
            .eq("user_id", user.id)
            .order("created_at", { ascending: false }),
          fetchUserEquipment(user.id),
        ]);

        if (!mounted) return;

        if (exercisesRes.error) {
          throw new Error(exercisesRes.error.message);
        }

        const seen = new Set<string>();
        const unique: Exercise[] = [];
        for (const ex of exercisesRes.data || []) {
          const key = ex.name.trim().toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            unique.push(ex);
          }
        }
        setLibrary(unique);
        setAvailableEquipment(equipmentList);
      } catch (err) {
        if (mounted) {
          setToast({
            message:
              err instanceof Error
                ? err.message
                : "Failed to load exercise library.",
            tone: "error",
          });
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }

    loadLibrary();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        loadLibrary();
      } else {
        setUserId(null);
        setLibrary([]);
        setAvailableEquipment(["Bodyweight"]);
        setDraftExercises([]);
        setLoading(false);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const checkGear = useCallback(
    (ex: Pick<Exercise, "equipment_required">) =>
      hasRequiredGear(ex.equipment_required, availableEquipment),
    [availableEquipment]
  );

  const missingGearDrafts = useMemo(
    () => draftExercises.filter((ex) => !checkGear(ex)),
    [draftExercises, checkGear]
  );

  const filteredLibrary = useMemo(() => {
    return library.filter((ex) => {
      const matchesModality =
        modalityFilter === "All" || ex.modality === modalityFilter;
      const matchesSearch =
        !search.trim() ||
        ex.name.toLowerCase().includes(search.toLowerCase()) ||
        ex.movement_pattern.toLowerCase().includes(search.toLowerCase());
      const matchesGear = !onlyReadyWithGear || checkGear(ex);
      return matchesModality && matchesSearch && matchesGear;
    });
  }, [library, modalityFilter, search, onlyReadyWithGear, checkGear]);

  const addToDraft = (ex: Exercise) => {
    const { id: _ignored, last_log: _lastLog, ...rest } = ex;
    void _ignored;
    void _lastLog;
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

  const requestExerciseSwap = async (
    target: DraftExercise
  ): Promise<Omit<Exercise, "id">> => {
    const { draftId: _draftId, ...exercisePayload } = target;
    void _draftId;
    const res = await apiFetch("/api/swap", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        exercise: exercisePayload,
        available_equipment: availableEquipment,
      }),
    });

    return res.json();
  };

  const handleSwapDraftExercise = async (target: DraftExercise) => {
    setSwappingId(target.draftId);
    try {
      const swapped = await requestExerciseSwap(target);

      setSwapHistory((history) => [...history, draftExercises]);
      setDraftExercises((prev) =>
        prev.map((ex) =>
          ex.draftId === target.draftId
            ? { ...swapped, draftId: target.draftId }
            : ex
        )
      );
      setToast({
        message: `Swapped to ${swapped.name}.`,
        tone: "success",
      });
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : "Failed to swap exercise",
        tone: "error",
      });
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
          const swapped = await requestExerciseSwap(target);
          return { draftId: target.draftId, swapped };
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
        setToast({
          message: `Swapped ${swappedById.size} exercise(s), but ${failedCount} failed.`,
          tone: "error",
        });
      } else if (swappedById.size > 0) {
        setToast({
          message: `Swapped ${swappedById.size} exercise(s) to fit your gear.`,
          tone: "success",
        });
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
    setToast({ message: "Reverted last swap.", tone: "info" });
  };

  const handleSaveRoutine = async () => {
    if (!userId) {
      setToast({
        message:
          "Sign in with your email to save and sync custom routines across devices.",
        tone: "error",
      });
      return;
    }
    if (!title.trim()) {
      setToast({ message: "Give your routine a title.", tone: "error" });
      return;
    }
    if (draftExercises.length === 0) {
      setToast({ message: "Add at least one exercise.", tone: "error" });
      return;
    }

    setSaving(true);
    try {
      await insertWorkoutWithExercises(userId, {
        title: title.trim(),
        modality: workoutModality,
        estimated_minutes: estimatedMinutes,
        source_url: undefined,
        exercises: draftExercises.map(({ draftId: _draftId, ...rest }) => {
          void _draftId;
          return rest;
        }),
      });

      router.push("/");
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : "Failed to save routine",
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1C1917]">
      <TopNav />

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 pb-24 md:pb-12">
        {/* Page Heading */}
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
              <Zap className="h-3 w-3" />
              Routine Workspace
            </p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#1C1917]">
              Build your next session.
            </h1>
            <p className="mt-1 text-sm text-[#78716C]">
              Pick from your saved library. We&apos;ll keep every movement aligned with your available gear.
            </p>
          </div>
          {draftExercises.length > 0 && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#047857]">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Draft ready
            </span>
          )}
        </div>

        {!userId && !loading && (
          <div className="mb-6 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-xs text-[#78716C] shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
            <span className="font-medium text-[#1C1917]">
              Sign in with your email
            </span>{" "}
            to sync your workouts and routines across devices.
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* Left Column: 01 Saved Exercise Library */}
          <section className="lg:col-span-5 min-w-0 flex flex-col gap-3.5 rounded-2xl border border-stone-200 bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="rounded-md bg-stone-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#78716C]">
                  01
                </span>
                <h2 className="text-sm font-semibold text-[#1C1917]">
                  Saved Exercise Library
                </h2>
              </div>
              <span className="rounded-full bg-stone-100 px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#78716C]">
                {filteredLibrary.length}
              </span>
            </div>

            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#78716C]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search exercises..."
                className="w-full rounded-xl border border-stone-200 bg-[#FAF9F6] py-2 pl-9 pr-3 text-xs text-[#1C1917] placeholder:text-stone-400 focus:border-[#1C1917] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {ALL_MODALITIES.map((mod) => (
                <button
                  key={mod}
                  type="button"
                  onClick={() => setModalityFilter(mod)}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-medium border transition active:scale-[0.98] ${
                    modalityFilter === mod
                      ? "border-[#1C1917] bg-[#1C1917] text-white"
                      : "border-stone-200 bg-white text-[#78716C] hover:border-stone-300 hover:text-[#1C1917]"
                  }`}
                >
                  {mod}
                </button>
              ))}
            </div>

            {/* Ready with My Gear Toggle Banner */}
            <button
              type="button"
              onClick={() => setOnlyReadyWithGear((prev) => !prev)}
              className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition active:scale-[0.99] ${
                onlyReadyWithGear
                  ? "border-emerald-300 bg-[#ECFDF5]"
                  : "border-emerald-200/80 bg-[#ECFDF5]/60 hover:bg-[#ECFDF5]"
              }`}
            >
              <div>
                <p className="text-xs font-semibold text-[#047857]">
                  Ready with My Gear
                </p>
                <p className="text-[11px] text-emerald-800/75">
                  Hide exercises requiring missing equipment
                </p>
              </div>
              <span
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  onlyReadyWithGear ? "bg-emerald-600" : "bg-stone-300"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                    onlyReadyWithGear ? "translate-x-4.5" : "translate-x-0.5"
                  }`}
                />
              </span>
            </button>

            <div className="mt-1 max-h-[55vh] space-y-2 overflow-y-auto pr-1">
              {loading ? (
                <div className="space-y-2">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className="h-14 animate-pulse rounded-xl border border-stone-200 bg-[#FAF9F6]"
                    />
                  ))}
                </div>
              ) : filteredLibrary.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#78716C]">
                  {!userId
                    ? "Sign in to load your saved exercises."
                    : "No matching exercises found."}
                </p>
              ) : (
                filteredLibrary.map((ex) => (
                  <div
                    key={ex.id}
                    className="flex items-center justify-between gap-2.5 rounded-xl border border-stone-200/90 bg-white p-3 hover:border-stone-300 transition"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-[#FAF9F6] text-[#78716C]">
                        <Dumbbell className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#1C1917]">
                          {ex.name}
                        </p>
                        <p className="truncate text-[11px] text-[#78716C]">
                          {ex.movement_pattern} ·{" "}
                          {ex.equipment_required.join(" · ") || "Bodyweight"}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!checkGear(ex) && (
                        <span className="rounded-md border border-amber-200 bg-[#FFFBEB] px-2 py-0.5 text-[10px] font-medium text-[#92400E]">
                          Missing gear
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => addToDraft(ex)}
                        className="rounded-lg border border-stone-200 bg-white p-1.5 text-[#1C1917] hover:bg-[#1C1917] hover:text-white hover:border-[#1C1917] active:scale-[0.98] transition"
                        title="Add to routine"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Right Column: 02 Assemble Routine */}
          <section className="lg:col-span-7 min-w-0 flex flex-col gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
            <div className="flex items-center gap-2.5">
              <span className="rounded-md bg-stone-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#78716C]">
                02
              </span>
              <h2 className="text-sm font-semibold text-[#1C1917]">
                Assemble Routine
              </h2>
            </div>

            <div className="grid gap-3 sm:grid-cols-12">
              <label className="sm:col-span-6 flex flex-col gap-1 text-xs">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
                  Routine Title
                </span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Explosive Lower Body & Hip Mobility"
                  className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-3 py-2 text-sm text-[#1C1917] placeholder:text-stone-400 focus:border-[#1C1917] focus:bg-white focus:outline-none"
                />
              </label>

              <label className="sm:col-span-4 flex flex-col gap-1 text-xs">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
                  Primary Modality
                </span>
                <select
                  value={workoutModality}
                  onChange={(e) => setWorkoutModality(e.target.value)}
                  className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-3 py-2 text-xs font-medium text-[#1C1917] focus:border-[#1C1917] focus:bg-white focus:outline-none"
                >
                  {ALL_MODALITIES.filter((m) => m !== "All").map((mod) => (
                    <option key={mod} value={mod}>
                      {mod}
                    </option>
                  ))}
                </select>
              </label>

              <label className="sm:col-span-2 flex flex-col gap-1 text-xs">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
                  Est. Min
                </span>
                <input
                  type="number"
                  min={5}
                  step={5}
                  value={estimatedMinutes}
                  onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                  className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-3 py-2 font-mono text-xs font-semibold tabular-nums text-[#1C1917] focus:border-[#1C1917] focus:bg-white focus:outline-none"
                />
              </label>
            </div>

            {/* Selected Exercises List */}
            <div className="flex-1 space-y-2.5 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[#1C1917]">
                  Selected Exercises{" "}
                  <span className="font-normal text-[#78716C]">
                    ({draftExercises.length})
                  </span>
                </h3>
                <div className="flex items-center gap-2">
                  {swapHistory.length > 0 && (
                    <button
                      type="button"
                      onClick={handleUndoSwap}
                      disabled={swappingAll || swappingId !== null}
                      className="flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#78716C] hover:text-[#1C1917] disabled:opacity-50 active:scale-[0.98] transition"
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
                      className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-[#FFFBEB] px-3 py-1.5 text-xs font-medium text-[#92400E] hover:bg-amber-100/70 disabled:opacity-50 active:scale-[0.98] transition"
                    >
                      {swappingAll ? (
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {swappingAll
                        ? `Swapping ${missingGearDrafts.length}...`
                        : `Swap All Missing Gear (${missingGearDrafts.length})`}
                    </button>
                  )}
                </div>
              </div>

              {draftExercises.length === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-300 bg-[#FAF9F6] p-10 text-center text-xs text-[#78716C]">
                  Click <span className="font-semibold text-[#1C1917]">+</span>{" "}
                  on exercises from the left to build your workout.
                </div>
              ) : (
                draftExercises.map((ex, idx) => {
                  const missingGear = !checkGear(ex);
                  const isSwapping =
                    swappingId === ex.draftId || (swappingAll && missingGear);

                  return (
                    <div
                      key={ex.draftId}
                      className={`rounded-xl border p-3.5 transition ${
                        missingGear
                          ? "border-amber-200 bg-[#FFFBEB]/40"
                          : "border-stone-200 bg-[#FAF9F6]/70"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <GripVertical className="h-4 w-4 shrink-0 text-stone-300" />
                          <span className="font-mono text-xs text-[#78716C]">
                            {String(idx + 1).padStart(2, "0")}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[#1C1917]">
                              {ex.name}
                            </p>
                            <p className="truncate text-[11px] text-[#78716C]">
                              {ex.movement_pattern} ·{" "}
                              {ex.equipment_required.join(" · ") || "Bodyweight"}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {missingGear && (
                            <>
                              <span className="rounded-md border border-amber-200 bg-[#FFFBEB] px-2 py-0.5 text-[10px] font-medium text-[#92400E]">
                                Missing
                              </span>
                              <button
                                type="button"
                                onClick={() => handleSwapDraftExercise(ex)}
                                disabled={isSwapping}
                                className="flex items-center gap-1 rounded-lg border border-amber-200 bg-white px-2 py-1 text-[11px] font-medium text-[#92400E] hover:bg-[#FFFBEB] disabled:opacity-50 active:scale-[0.98] transition"
                              >
                                <RefreshCw
                                  className={`h-3 w-3 ${isSwapping ? "animate-spin" : ""}`}
                                />
                                {isSwapping ? "Swapping..." : "Smart Swap"}
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => moveExercise(idx, -1)}
                            disabled={idx === 0}
                            className="rounded-lg border border-stone-200 bg-white p-1 text-[#78716C] hover:text-[#1C1917] disabled:opacity-30"
                            title="Move up"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveExercise(idx, 1)}
                            disabled={idx === draftExercises.length - 1}
                            className="rounded-lg border border-stone-200 bg-white p-1 text-[#78716C] hover:text-[#1C1917] disabled:opacity-30"
                            title="Move down"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeFromDraft(ex.draftId)}
                            className="rounded-lg border border-stone-200 bg-white p-1 text-red-600 hover:bg-red-50"
                            title="Remove"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
                            Sets
                          </span>
                          <input
                            type="number"
                            min={1}
                            value={ex.sets}
                            onChange={(e) =>
                              updateDraftField(
                                ex.draftId,
                                "sets",
                                Number(e.target.value)
                              )
                            }
                            className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 font-mono font-semibold tabular-nums text-[#1C1917]"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
                            Reps
                          </span>
                          <input
                            type="text"
                            value={ex.reps}
                            onChange={(e) =>
                              updateDraftField(ex.draftId, "reps", e.target.value)
                            }
                            className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 font-mono font-semibold tabular-nums text-[#1C1917]"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
                            Rest (s)
                          </span>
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
                            className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 font-mono font-semibold tabular-nums text-[#1C1917]"
                          />
                        </label>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4">
              <div className="text-xs">
                <p className="font-semibold text-[#1C1917]">
                  {draftExercises.length} exercise
                  {draftExercises.length === 1 ? "" : "s"}
                </p>
                <p className="text-[#78716C]">
                  Estimated time · {estimatedMinutes} minutes
                </p>
              </div>
              <button
                type="button"
                onClick={handleSaveRoutine}
                disabled={saving || draftExercises.length === 0}
                className="flex items-center justify-center gap-2 rounded-xl bg-[#1C1917] px-5 py-2.5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50 active:scale-[0.98] transition"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Save Routine to Library
              </button>
            </div>
          </section>
        </div>
      </main>

      <Toast
        message={toast?.message || null}
        tone={toast?.tone ?? "info"}
        onDismiss={() => setToast(null)}
      />

      <BottomNav />
    </div>
  );
}
