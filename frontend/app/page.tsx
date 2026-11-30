"use client";

import {
  useState,
  useEffect,
  useRef,
  useMemo,
  useSyncExternalStore,
} from "react";
import {
  Exercise,
  Workout,
  ALL_MODALITIES,
  DEFAULT_EQUIPMENT,
} from "@/types/workout";
import { useWorkouts } from "@/hooks/useWorkouts";
import { apiFetch } from "@/lib/api";
import { getMissingGear } from "@/lib/equipment";
import TopNav from "@/components/TopNav";
import BottomNav from "@/components/BottomNav";
import Toast, { ToastTone } from "@/components/Toast";
import ActiveSessionView, {
  CompletedExercisePayload,
} from "@/components/ActiveSessionView";
import AddExerciseModal from "@/components/AddExerciseModal";
import {
  Link2,
  Upload,
  Loader2,
  Trash2,
  Plus,
  CloudUpload,
  Clock,
  Dumbbell,
  Flame,
  Play,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

const emptySubscribe = () => () => {};
const getClientTodayLabel = () =>
  new Date().toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
const getServerTodayLabel = () => "";

const URL_EXTRACTION_STAGES = [
  "Downloading media...",
  "Analyzing exercises...",
  "Finding form videos...",
];

const IMAGE_EXTRACTION_STAGES = [
  "Reading screenshot...",
  "Analyzing exercises...",
  "Finding form videos...",
];

export default function HomePage() {
  const [urlInput, setUrlInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [extractStage, setExtractStage] = useState<string | null>(null);
  const [failedUrlError, setFailedUrlError] = useState<string | null>(null);
  const [showCaptionFallback, setShowCaptionFallback] = useState(false);
  const [captionText, setCaptionText] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedModality, setSelectedModality] = useState("All");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [activeWorkoutId, setActiveWorkoutId] = useState<string | null>(null);
  const todayLabel = useSyncExternalStore(
    emptySubscribe,
    getClientTodayLabel,
    getServerTodayLabel
  );
  const [toast, setToast] = useState<{
    message: string;
    tone: ToastTone;
  } | null>(null);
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
    persistExercise,
    finishActiveSession,
    toggleEquipment,
    deleteWorkout,
    addExercise,
  } = useWorkouts();

  const [addTargetWorkout, setAddTargetWorkout] = useState<Workout | null>(
    null
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const startStageProgress = (stages: string[]) => {
    setExtractStage(stages[0]);
    const t1 = setTimeout(() => setExtractStage(stages[1]), 3500);
    const t2 = setTimeout(() => setExtractStage(stages[2]), 10000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      setExtractStage(null);
    };
  };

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
        const stopStages = startStageProgress(IMAGE_EXTRACTION_STAGES);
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
            allowGuest: true,
          });
          const data = await res.json();
          await saveWorkout(data);
          setToast({
            message: userId
              ? "Workout extracted from shared screenshot."
              : "Workout extracted! Sign in to save and sync across devices.",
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
          stopStages();
          setLoading(false);
        }
      })();
      return;
    }

    if (importUrl) {
      (async () => {
        setUrlInput(importUrl);
        setLoading(true);
        const stopStages = startStageProgress(URL_EXTRACTION_STAGES);
        try {
          const res = await apiFetch("/api/extract/url", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: importUrl }),
            allowGuest: true,
          });
          const data = await res.json();
          await saveWorkout({ ...data, source_url: importUrl });
          setUrlInput("");
          setToast({
            message: userId
              ? "Workout extracted from shared link."
              : "Workout extracted! Sign in to save and sync across devices.",
            tone: "success",
          });
        } catch (err) {
          setToast({
            message:
              err instanceof Error ? err.message : "Error extracting shared URL",
            tone: "error",
          });
        } finally {
          stopStages();
          setLoading(false);
        }
      })();
    }
  }, [saveWorkout, userId]);

  const handleExtractUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    setLoading(true);
    setFailedUrlError(null);
    const stopStages = startStageProgress(URL_EXTRACTION_STAGES);
    try {
      const res = await apiFetch("/api/extract/url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: urlInput }),
        allowGuest: true,
      });
      const data = await res.json();
      await saveWorkout({ ...data, source_url: urlInput });
      setUrlInput("");
      setShowCaptionFallback(false);
      setToast({
        message: userId
          ? "Workout added to your library."
          : "Workout extracted! Sign in to save and sync across devices.",
        tone: "success",
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Error extracting URL";
      setFailedUrlError(msg);
      setToast({
        message: msg,
        tone: "error",
      });
    } finally {
      stopStages();
      setLoading(false);
    }
  };

  const handleExtractCaption = async () => {
    if (!captionText.trim()) return;
    setLoading(true);
    setExtractStage("Analyzing caption text...");
    setFailedUrlError(null);
    try {
      const res = await apiFetch("/api/extract/text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: captionText,
          source_url: urlInput.trim() || null,
        }),
        allowGuest: true,
      });
      const data = await res.json();
      await saveWorkout({
        ...data,
        source_url: urlInput.trim() || undefined,
      });
      setCaptionText("");
      setUrlInput("");
      setShowCaptionFallback(false);
      setToast({
        message: userId
          ? "Workout extracted from caption."
          : "Workout extracted! Sign in to save and sync across devices.",
        tone: "success",
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Caption extraction failed";
      setFailedUrlError(msg);
      setToast({
        message: msg,
        tone: "error",
      });
    } finally {
      setExtractStage(null);
      setLoading(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setLoading(true);
    const stopStages = startStageProgress(IMAGE_EXTRACTION_STAGES);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await apiFetch("/api/extract/image", {
        method: "POST",
        body: formData,
        allowGuest: true,
      });
      const data = await res.json();
      await saveWorkout({ ...data });
      setToast({
        message: userId
          ? "Workout extracted from screenshot."
          : "Workout extracted! Sign in to save and sync across devices.",
        tone: "success",
      });
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : "Error extracting image",
        tone: "error",
      });
    } finally {
      stopStages();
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

  const handleFinishActiveSession = async (
    workoutId: string,
    completed: CompletedExercisePayload[]
  ) => {
    try {
      const count = await finishActiveSession(workoutId, completed);
      if (count > 0) {
        setToast({
          message: userId
            ? `Logged ${count} exercise${count === 1 ? "" : "s"} to your history.`
            : "Saved on this device — sign in to sync.",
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
      throw err;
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

  const activeWorkout = activeWorkoutId
    ? workouts.find((w) => w.id === activeWorkoutId) ?? null
    : null;

  const suggestedWorkout = useMemo(() => {
    if (workouts.length === 0) return null;

    const enriched = workouts.map((w) => {
      let lastTrainedAt: number | null = null;
      for (const ex of w.exercises) {
        if (ex.last_log?.completed_at) {
          const ts = new Date(ex.last_log.completed_at).getTime();
          if (lastTrainedAt === null || ts > lastTrainedAt) {
            lastTrainedAt = ts;
          }
        }
      }
      const gearReady =
        w.exercises.length > 0 &&
        w.exercises.every(
          (ex) =>
            getMissingGear(ex.equipment_required, availableEquipment).length === 0
        );
      return { workout: w, lastTrainedAt, gearReady };
    });

    const readyMatches = enriched.filter((item) => item.gearReady);
    if (readyMatches.length > 0) {
      readyMatches.sort((a, b) => {
        if (a.lastTrainedAt === null && b.lastTrainedAt !== null) return -1;
        if (a.lastTrainedAt !== null && b.lastTrainedAt === null) return 1;
        if (a.lastTrainedAt === null && b.lastTrainedAt === null) return 0;
        return (a.lastTrainedAt ?? 0) - (b.lastTrainedAt ?? 0);
      });
      const pick = readyMatches[0];
      return {
        badge: "Suggested Today",
        workout: pick.workout,
        subtitle: pick.lastTrainedAt
          ? `Last trained ${new Date(pick.lastTrainedAt).toLocaleDateString(
              undefined,
              { month: "short", day: "numeric" }
            )} · Matches your gear`
          : `Matches your gear · ~${pick.workout.estimated_minutes} min`,
      };
    }

    const logged = enriched
      .filter((item) => item.lastTrainedAt !== null)
      .sort((a, b) => (b.lastTrainedAt ?? 0) - (a.lastTrainedAt ?? 0));
    if (logged.length > 0) {
      const pick = logged[0];
      return {
        badge: "Repeat Last Workout",
        workout: pick.workout,
        subtitle: `Last trained ${new Date(
          pick.lastTrainedAt!
        ).toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
        })} · ${pick.workout.exercises.length} exercises`,
      };
    }

    return null;
  }, [workouts, availableEquipment]);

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
        {activeWorkout ? (
          <ActiveSessionView
            workout={activeWorkout}
            availableEquipment={availableEquipment}
            isGuest={!userId}
            onClose={() => setActiveWorkoutId(null)}
            onSwap={(ex) => swapExercise(activeWorkout.id, ex)}
            onFinishSession={(payload) =>
              handleFinishActiveSession(activeWorkout.id, payload)
            }
          />
        ) : (
          <>
            {/* Editorial Hero Header */}
            <section className="mb-5 flex flex-wrap items-end justify-between gap-4">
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
                Try{" "}
                <span className="font-medium text-[#1C1917]">
                  1 free workout extraction
                </span>{" "}
                below — or sign in with your email to unlock unlimited Smart Swap and sync across devices.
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
            <section className="mb-5 rounded-2xl border border-stone-200 bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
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
                    placeholder="Paste Reel or Short URL..."
                    className="w-full rounded-xl border border-stone-200 bg-[#FAF9F6] py-2.5 pl-10 pr-4 text-sm text-[#1C1917] placeholder:text-stone-400 focus:border-[#1C1917] focus:bg-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex items-center justify-center gap-2 rounded-xl bg-[#1C1917] px-5 py-2.5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60 active:scale-[0.98] transition"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{extractStage || "Extracting..."}</span>
                    </>
                  ) : (
                    "Extract"
                  )}
                </button>
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm font-medium text-[#1C1917] hover:bg-stone-50 active:scale-[0.98] transition">
                  <Upload className="h-4 w-4 text-[#78716C]" />
                  Screenshot
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>
              </form>

              {failedUrlError && (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/90 p-3 text-xs text-amber-900 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium">
                      Couldn&apos;t pull that link automatically ({failedUrlError}).
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setFailedUrlError(null);
                        setShowCaptionFallback(false);
                      }}
                      className="text-amber-700 hover:text-amber-950"
                    >
                      Dismiss
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="rounded-lg bg-[#1C1917] px-3 py-1.5 text-xs font-medium text-white hover:bg-stone-800 active:scale-[0.98] transition"
                    >
                      Upload Screenshot Instead
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCaptionFallback((v) => !v)}
                      className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100/60 active:scale-[0.98] transition"
                    >
                      {showCaptionFallback
                        ? "Hide Caption Box"
                        : "Paste Caption Text"}
                    </button>
                  </div>

                  {showCaptionFallback && (
                    <div className="space-y-2 pt-1">
                      <textarea
                        rows={4}
                        value={captionText}
                        onChange={(e) => setCaptionText(e.target.value)}
                        placeholder="Paste the Instagram caption or workout list here..."
                        className="w-full rounded-xl border border-amber-200 bg-white p-2.5 text-xs text-[#1C1917] focus:border-[#1C1917] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={loading || captionText.trim().length < 10}
                        onClick={handleExtractCaption}
                        className="rounded-xl bg-[#1C1917] px-4 py-2 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-40"
                      >
                        Extract from Caption
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Mobile Collapsible Filters & Gear Toggle */}
            <div className="mb-4 md:hidden">
              <button
                type="button"
                onClick={() => setMobileFiltersOpen((prev) => !prev)}
                className="flex w-full items-center justify-between rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-xs font-medium text-[#1C1917] shadow-2xs"
              >
                <span className="flex items-center gap-2">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#78716C]" />
                  Filters &amp; Gear
                  <span className="rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-semibold text-[#047857]">
                    {availableEquipment.length} gear
                  </span>
                  {selectedModality !== "All" && (
                    <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium text-[#78716C]">
                      {selectedModality}
                    </span>
                  )}
                </span>
                {mobileFiltersOpen ? (
                  <ChevronUp className="h-4 w-4 text-[#78716C]" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-[#78716C]" />
                )}
              </button>
            </div>

            {/* Equipment Pantry & Modality Filter Tabs */}
            <div
              className={`${
                mobileFiltersOpen ? "block" : "hidden"
              } md:block space-y-5 mb-7`}
            >
              <section>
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

              <section className="flex gap-2 overflow-x-auto pb-1">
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
            </div>

            {/* Suggested Today / Repeat Last Bar */}
            {suggestedWorkout && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-[#ECFDF5]/80 px-4 py-3">
                <div className="min-w-0">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#047857]">
                    {suggestedWorkout.badge}
                  </span>
                  <p className="truncate text-sm font-bold text-[#1C1917]">
                    {suggestedWorkout.workout.title}
                  </p>
                  <p className="text-xs text-[#78716C]">
                    {suggestedWorkout.subtitle} ·{" "}
                    {suggestedWorkout.workout.exercises.length} exercises
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveWorkoutId(suggestedWorkout.workout.id)}
                  className="shrink-0 rounded-xl bg-[#1C1917] px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800 active:scale-[0.98] transition"
                >
                  Start Session
                </button>
              </div>
            )}

            {/* Collapsible Workout Summary Cards */}
            <section className="space-y-4">
              {loadingData ? (
                <div className="grid gap-4 md:grid-cols-2">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className="h-44 animate-pulse rounded-2xl border border-stone-200 bg-white p-5"
                    />
                  ))}
                </div>
              ) : filteredWorkouts.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-stone-300 bg-white/70 p-12 text-center">
                  <Dumbbell className="mx-auto mb-3 h-7 w-7 text-stone-400" />
                  <p className="text-sm font-medium text-[#1C1917]">
                    Your workout library is empty
                  </p>
                  <p className="mt-1 text-xs text-[#78716C]">
                    Paste a Reel or Short URL or upload a screenshot above to extract your first routine.
                  </p>
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {filteredWorkouts.map((workout) => {
                    const missingCount = workout.exercises.filter(
                      (ex) =>
                        getMissingGear(
                          ex.equipment_required,
                          availableEquipment
                        ).length > 0
                    ).length;

                    return (
                      <article
                        key={workout.id}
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
                              onClick={() => setActiveWorkoutId(workout.id)}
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
                            onClick={() => setAddTargetWorkout(workout)}
                            className="flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1917] hover:bg-stone-50 active:scale-[0.98] transition"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Add Exercise
                          </button>

                          {confirmDeleteId === workout.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleConfirmDelete(workout.id)}
                                disabled={deletingId === workout.id}
                                className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                              >
                                {deletingId === workout.id
                                  ? "Deleting..."
                                  : "Confirm"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                disabled={deletingId === workout.id}
                                className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#78716C]"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(workout.id)}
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
                  })}
                </div>
              )}
            </section>
          </>
        )}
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
