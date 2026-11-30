"use client";

import { useState, useEffect, useRef, useSyncExternalStore } from "react";
import {
  Exercise,
  Workout,
  ALL_MODALITIES,
  DEFAULT_EQUIPMENT,
} from "@/types/workout";
import { useWorkouts } from "@/hooks/useWorkouts";
import { apiFetch } from "@/lib/api";
import TopNav from "@/components/TopNav";
import BottomNav from "@/components/BottomNav";
import Toast, { ToastTone } from "@/components/Toast";
import ExerciseCard from "@/components/ExerciseCard";
import AddExerciseModal from "@/components/AddExerciseModal";
import {
  Link2,
  Upload,
  Loader2,
  Trash2,
  Plus,
  CheckCheck,
  CloudUpload,
  Clock,
  Dumbbell,
  Flame,
} from "lucide-react";

const emptySubscribe = () => () => {};
const getClientTodayLabel = () =>
  new Date().toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
const getServerTodayLabel = () => "";

export default function HomePage() {
  const [urlInput, setUrlInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [selectedModality, setSelectedModality] = useState("All");
  const todayLabel = useSyncExternalStore(
    emptySubscribe,
    getClientTodayLabel,
    getServerTodayLabel
  );
  const [toast, setToast] = useState<{
    message: string;
    tone: ToastTone;
  } | null>(null);
  const [finishingWorkoutId, setFinishingWorkoutId] = useState<string | null>(
    null
  );
  const [syncingGuest, setSyncingGuest] = useState(false);

  const {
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
    finishWorkoutSession,
    toggleEquipment,
    deleteWorkout,
    addExercise,
  } = useWorkouts();

  const [addTargetWorkout, setAddTargetWorkout] = useState<Workout | null>(
    null
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleConfirmDelete = async (workoutId: string) => {
    setDeletingId(workoutId);
    try {
      await deleteWorkout(workoutId);
      setToast({ message: "Workout deleted.", tone: "info" });
    } catch (err) {
      setToast({
        message:
          err instanceof Error ? err.message : "Failed to delete workout",
        tone: "error",
      });
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  const handledShareRef = useRef(false);

  useEffect(() => {
    if (handledShareRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const importUrl = params.get("importUrl");
    const importImage = params.get("importImage");

    if (!importUrl && !importImage) return;
    handledShareRef.current = true;

    window.history.replaceState({}, "", "/");

    if (importImage) {
      (async () => {
        setLoading(true);
        try {
          const cache = await caches.open("repvault-share-target");
          const cachedResponse = await cache.match("/shared-screenshot");
          if (!cachedResponse) return;

          const blob = await cachedResponse.blob();
          const fileName = decodeURIComponent(
            cachedResponse.headers.get("X-File-Name") || "screenshot.jpg"
          );
          await cache.delete("/shared-screenshot");

          const file = new File([blob], fileName, {
            type: blob.type || "image/jpeg",
          });

          const formData = new FormData();
          formData.append("file", file);

          const res = await apiFetch("/api/extract/image", {
            method: "POST",
            body: formData,
          });
          const data = await res.json();
          await saveWorkout(data);
          setToast({
            message: "Workout extracted from shared screenshot.",
            tone: "success",
          });
        } catch (err) {
          setToast({
            message:
              err instanceof Error
                ? err.message
                : "Error extracting shared image",
            tone: "error",
          });
        } finally {
          setLoading(false);
        }
      })();
      return;
    }

    if (importUrl) {
      (async () => {
        setUrlInput(importUrl);
        setLoading(true);
        try {
          const res = await apiFetch("/api/extract/url", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: importUrl }),
          });
          const data = await res.json();
          await saveWorkout({ ...data, source_url: importUrl });
          setUrlInput("");
          setToast({
            message: "Workout extracted from shared link.",
            tone: "success",
          });
        } catch (err) {
          setToast({
            message:
              err instanceof Error ? err.message : "Error extracting shared URL",
            tone: "error",
          });
        } finally {
          setLoading(false);
        }
      })();
    }
  }, [saveWorkout]);

  const handleExtractUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    setLoading(true);
    try {
      const res = await apiFetch("/api/extract/url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: urlInput }),
      });
      const data = await res.json();
      await saveWorkout({ ...data, source_url: urlInput });
      setUrlInput("");
      setToast({
        message: "Workout added to your library.",
        tone: "success",
      });
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : "Error extracting URL",
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setLoading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await apiFetch("/api/extract/image", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      await saveWorkout({ ...data });
      setToast({
        message: "Workout extracted from screenshot.",
        tone: "success",
      });
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : "Error extracting image",
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  };

  const swapExercise = async (workoutId: string, exercise: Exercise) => {
    try {
      const res = await apiFetch("/api/swap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exercise,
          available_equipment: availableEquipment,
        }),
      });
      const swapped = await res.json();
      await persistExercise(workoutId, {
        ...swapped,
        id: exercise.id,
        last_log: exercise.last_log ?? null,
      });
      setToast({
        message: `Swapped to ${swapped.name}.`,
        tone: "success",
      });
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : "Swap failed",
        tone: "error",
      });
    }
  };

  const handleFinishSession = async (workoutId: string) => {
    setFinishingWorkoutId(workoutId);
    try {
      const count = await finishWorkoutSession(workoutId);
      if (count > 0) {
        setToast({
          message: `Logged ${count} completed exercise${count === 1 ? "" : "s"} to your history.`,
          tone: "success",
        });
      }
    } catch (err) {
      setToast({
        message:
          err instanceof Error
            ? err.message
            : "Failed to log workout session",
        tone: "error",
      });
    } finally {
      setFinishingWorkoutId(null);
    }
  };

  const handleSyncGuest = async () => {
    setSyncingGuest(true);
    try {
      const count = await syncGuestWorkouts();
      if (count > 0) {
        setToast({
          message: `Synced ${count} offline workout${count === 1 ? "" : "s"} to your account.`,
          tone: "success",
        });
      }
    } finally {
      setSyncingGuest(false);
    }
  };

  const filteredWorkouts = workouts.filter(
    (w) =>
      selectedModality === "All" ||
      w.modality === selectedModality ||
      w.exercises.some((ex) => ex.modality === selectedModality)
  );

  const activeToastMessage = syncError || toast?.message || null;
  const activeToastTone: ToastTone = syncError
    ? "error"
    : toast?.tone ?? "info";

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1C1917]">
      <TopNav />

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 pb-24 md:pb-12">
        {/* Editorial Hero Header */}
        <section className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-widest text-[#78716C]">
              <span className="h-px w-4 bg-stone-400" />
              Your Training, Decoded
            </p>
            <h1 className="mt-1.5 text-3xl sm:text-4xl font-bold tracking-tight text-[#1C1917]">
              Train with <span className="text-[#78716C]">intention.</span>
            </h1>
            <p className="mt-1 text-sm text-[#78716C]">
              Your movement library, built around the way you train.
            </p>
          </div>

          <div className="flex flex-col items-end gap-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-medium text-[#1C1917] shadow-2xs">
              <Flame className="h-3.5 w-3.5 text-amber-600" />
              <span>
                {streakDays > 0
                  ? `${streakDays} day streak`
                  : "Start your streak"}
              </span>
            </div>
            {todayLabel && (
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#78716C]">
                {todayLabel}
              </span>
            )}
          </div>
        </section>

        {/* Sign-in & Guest Sync Banners */}
        {!loadingData && !userId && (
          <div className="mb-5 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-xs text-[#78716C] shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
            <span className="font-medium text-[#1C1917]">Sign in with your email</span>{" "}
            to run AI extraction, Smart Swap, and sync your equipment pantry &amp; history across devices.
          </div>
        )}

        {userId && pendingGuestWorkouts.length > 0 && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E]">
            <div className="flex items-center gap-2">
              <CloudUpload className="h-4 w-4 shrink-0" />
              <span>
                You have {pendingGuestWorkouts.length} unsynced local workout
                {pendingGuestWorkouts.length === 1 ? "" : "s"} from before sign-in.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSyncGuest}
                disabled={syncingGuest}
                className="rounded-lg bg-[#1C1917] px-3 py-1.5 font-medium text-white hover:bg-stone-800 disabled:opacity-50 active:scale-[0.98] transition"
              >
                {syncingGuest ? "Syncing..." : "Sync to Account"}
              </button>
              <button
                type="button"
                onClick={discardGuestWorkouts}
                disabled={syncingGuest}
                className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-medium text-[#92400E] hover:bg-amber-50 active:scale-[0.98] transition"
              >
                Discard
              </button>
            </div>
          </div>
        )}

        {/* Hero Ingestion Card */}
        <section className="mb-6 rounded-2xl border border-stone-200 bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
          <form
            onSubmit={handleExtractUrl}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <div className="relative flex-1">
              <Link2 className="absolute left-3.5 top-3 h-4 w-4 text-[#78716C]" />
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="Paste Instagram Reel, YouTube Short, or TikTok URL..."
                className="w-full rounded-xl border border-stone-200 bg-[#FAF9F6] py-2.5 pl-10 pr-4 text-sm text-[#1C1917] placeholder:text-stone-400 focus:border-[#1C1917] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="flex items-center justify-center gap-2 rounded-xl bg-[#1C1917] px-5 py-2.5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50 active:scale-[0.98] transition"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                "Extract"
              )}
            </button>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm font-medium text-[#1C1917] hover:bg-stone-50 active:scale-[0.98] transition">
              <Upload className="h-4 w-4 text-[#78716C]" />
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
        <section className="mb-5">
          <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
            My Equipment Pantry
          </h2>
          <div className="flex flex-wrap gap-2">
            {DEFAULT_EQUIPMENT.map((item) => {
              const active = availableEquipment.includes(item);
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => toggleEquipment(item)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium border transition active:scale-[0.98] ${
                    active
                      ? "border-emerald-200 bg-[#ECFDF5] text-[#047857]"
                      : "border-stone-200 bg-white text-[#78716C] hover:border-stone-300 hover:text-[#1C1917]"
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
        </section>

        {/* Category Filter Tabs */}
        <section className="mb-7 flex gap-2 overflow-x-auto pb-1">
          {ALL_MODALITIES.map((mod) => (
            <button
              key={mod}
              type="button"
              onClick={() => setSelectedModality(mod)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium border transition active:scale-[0.98] ${
                selectedModality === mod
                  ? "border-[#1C1917] bg-[#1C1917] text-white"
                  : "border-stone-200 bg-white text-[#78716C] hover:border-stone-300 hover:text-[#1C1917]"
              }`}
            >
              {mod}
            </button>
          ))}
        </section>

        {/* Workout List */}
        <section className="space-y-10">
          {loadingData ? (
            <div className="space-y-4">
              <div className="h-7 w-64 animate-pulse rounded-lg bg-stone-200/70" />
              <div className="grid gap-4 md:grid-cols-2">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-64 animate-pulse rounded-2xl border border-stone-200 bg-white p-5"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-7 w-7 rounded-full bg-stone-200" />
                      <div className="h-4 w-44 rounded bg-stone-200" />
                    </div>
                    <div className="mt-4 grid grid-cols-4 gap-2">
                      {[0, 1, 2, 3].map((c) => (
                        <div key={c} className="h-12 rounded-xl bg-stone-100" />
                      ))}
                    </div>
                    <div className="mt-4 h-10 rounded-xl bg-stone-100" />
                  </div>
                ))}
              </div>
            </div>
          ) : filteredWorkouts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-white/70 p-12 text-center">
              <Dumbbell className="mx-auto mb-3 h-7 w-7 text-stone-400" />
              <p className="text-sm font-medium text-[#1C1917]">
                Your workout library is empty
              </p>
              <p className="mt-1 text-xs text-[#78716C]">
                Paste a Reel URL or upload a workout screenshot above to extract your first routine.
              </p>
            </div>
          ) : (
            filteredWorkouts.map((workout) => {
              const completedCount = workout.exercises.filter(
                (ex) => ex.completed
              ).length;

              return (
                <div key={workout.id} className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-2xl font-bold tracking-tight text-[#1C1917]">
                        {workout.title}
                      </h2>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-xs text-[#78716C]">
                        <span className="rounded-md border border-stone-200 bg-white px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#1C1917]">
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

                    <div className="flex flex-wrap items-center gap-2">
                      {completedCount > 0 && (
                        <button
                          type="button"
                          onClick={() => handleFinishSession(workout.id)}
                          disabled={finishingWorkoutId === workout.id}
                          className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50 active:scale-[0.98] transition"
                        >
                          {finishingWorkoutId === workout.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCheck className="h-3.5 w-3.5" />
                          )}
                          Finish &amp; Log Session ({completedCount})
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setAddTargetWorkout(workout)}
                        className="flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-medium text-[#1C1917] hover:bg-stone-50 active:scale-[0.98] transition"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Exercise
                      </button>

                      {confirmDeleteId === workout.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleConfirmDelete(workout.id)}
                            disabled={deletingId === workout.id}
                            className="rounded-xl bg-red-600 px-3 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50 active:scale-[0.98] transition"
                          >
                            {deletingId === workout.id
                              ? "Deleting..."
                              : "Confirm Delete"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            disabled={deletingId === workout.id}
                            className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-[#78716C] hover:bg-stone-50 active:scale-[0.98] transition"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(workout.id)}
                          className="flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 active:scale-[0.98] transition"
                          title="Delete workout"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    {workout.exercises.map((ex) => (
                      <ExerciseCard
                        key={ex.id}
                        exercise={ex}
                        availableEquipment={availableEquipment}
                        onChangeLocal={(updated) =>
                          updateExerciseLocal(workout.id, updated)
                        }
                        onCommit={(updated) =>
                          persistExercise(workout.id, updated)
                        }
                        onSwap={(target) => swapExercise(workout.id, target)}
                      />
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </section>
      </main>

      {addTargetWorkout && (
        <AddExerciseModal
          workoutTitle={addTargetWorkout.title}
          onClose={() => setAddTargetWorkout(null)}
          onSubmit={async (newExercise) => {
            await addExercise(addTargetWorkout.id, newExercise);
            setToast({
              message: `Added ${newExercise.name}.`,
              tone: "success",
            });
          }}
        />
      )}

      <Toast
        message={activeToastMessage}
        tone={activeToastTone}
        onDismiss={() => {
          setToast(null);
          clearSyncError();
        }}
      />

      <BottomNav />
    </div>
  );
}
