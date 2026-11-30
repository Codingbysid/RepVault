"use client";

import { useState, useEffect } from "react";
import { Exercise } from "@/types/workout";
import { getMissingGear, normalizeEquipment } from "@/lib/equipment";
import {
  PlayCircle,
  RefreshCw,
  Check,
  Edit3,
  ExternalLink,
  Play,
  Pause,
  RotateCcw,
  StickyNote,
  History,
  Sparkles,
} from "lucide-react";

interface Props {
  exercise: Exercise;
  availableEquipment: string[];
  onChangeLocal: (updated: Exercise) => void;
  onCommit: (updated: Exercise) => Promise<void> | void;
  onSwap: (exercise: Exercise) => Promise<void>;
}

function getYouTubeEmbedId(url: string): string | null {
  const match = url.match(
    /(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  return match ? match[1] : null;
}

function playTimerChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    [880, 1174.66].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.18);
      gain.gain.setValueAtTime(0.18, now + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.18 + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.18);
      osc.stop(now + i * 0.18 + 0.26);
    });
  } catch {
    // Ignore if browser blocks audio before user gesture
  }
}

function formatSeconds(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export default function ExerciseCard({
  exercise,
  availableEquipment,
  onChangeLocal,
  onCommit,
  onSwap,
}: Props) {
  const [swapping, setSwapping] = useState(false);
  const [editingYt, setEditingYt] = useState(false);
  const [ytInput, setYtInput] = useState(exercise.youtube_url || "");
  const [showEmbed, setShowEmbed] = useState(false);
  const [timeLeft, setTimeLeft] = useState(exercise.rest_seconds || 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerDone, setTimerDone] = useState(false);

  // 1-second countdown interval
  useEffect(() => {
    if (!timerRunning) return;

    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          setTimerRunning(false);
          setTimerDone(true);
          playTimerChime();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [timerRunning]);

  const missingGear = getMissingGear(
    exercise.equipment_required,
    availableEquipment
  );
  const missingGearSet = new Set(missingGear.map(normalizeEquipment));
  const embedId = getYouTubeEmbedId(exercise.youtube_url || "");
  const totalRest = Math.max(1, exercise.rest_seconds || 60);
  const progressPct = Math.min(
    100,
    Math.max(0, ((totalRest - timeLeft) / totalRest) * 100)
  );

  const handleSwapClick = async () => {
    setSwapping(true);
    try {
      await onSwap(exercise);
    } finally {
      setSwapping(false);
    }
  };

  const toggleTimer = () => {
    if (timeLeft === 0) {
      setTimeLeft(exercise.rest_seconds || 60);
    }
    setTimerDone(false);
    setTimerRunning((prev) => !prev);
  };

  const resetTimer = () => {
    setTimerRunning(false);
    setTimerDone(false);
    setTimeLeft(exercise.rest_seconds || 60);
  };

  return (
    <div
      className={`rounded-2xl border bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)] transition ${
        exercise.completed
          ? "border-stone-200 border-l-[3px] border-l-emerald-600"
          : "border-stone-200"
      }`}
    >
      {/* Header Row */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            onClick={() =>
              onChangeLocal({ ...exercise, completed: !exercise.completed })
            }
            className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition active:scale-[0.98] ${
              exercise.completed
                ? "border-emerald-600 bg-emerald-600 text-white"
                : "border-stone-300 bg-white text-transparent hover:border-stone-400"
            }`}
            title="Mark complete for this session"
            aria-label={
              exercise.completed ? "Unmark exercise complete" : "Mark exercise complete"
            }
          >
            <Check className="h-4 w-4 stroke-[2.5]" />
          </button>

          <div className="min-w-0">
            <h3
              className={`font-semibold text-base leading-snug ${
                exercise.completed ? "text-[#78716C]" : "text-[#1C1917]"
              }`}
            >
              {exercise.name}
            </h3>
            <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] font-medium">
              <span className="rounded-md border border-stone-200/80 bg-[#FAF9F6] px-2 py-0.5 text-[#78716C]">
                {exercise.modality}
              </span>
              <span className="rounded-md border border-stone-200/80 bg-[#FAF9F6] px-2 py-0.5 text-[#78716C]">
                {exercise.movement_pattern}
              </span>
              {exercise.equipment_required.map((eq) => {
                const isMissing = missingGearSet.has(normalizeEquipment(eq));
                return (
                  <span
                    key={eq}
                    className={`rounded-md border px-2 py-0.5 ${
                      isMissing
                        ? "border-amber-200 bg-[#FFFBEB] text-[#92400E]"
                        : "border-stone-200/80 bg-[#FAF9F6] text-[#78716C]"
                    }`}
                  >
                    {eq}
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        {/* Smart Swap / Alt Button */}
        <button
          type="button"
          onClick={handleSwapClick}
          disabled={swapping}
          className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition active:scale-[0.98] disabled:opacity-50 ${
            missingGear.length > 0
              ? "border-amber-200 bg-[#FFFBEB] text-[#92400E] hover:bg-amber-100/70"
              : "border-stone-200 bg-[#FAF9F6] text-[#1C1917] hover:bg-stone-100"
          }`}
        >
          {swapping ? (
            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          ) : missingGear.length > 0 ? (
            <Sparkles className="h-3.5 w-3.5" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5 text-[#78716C]" />
          )}
          {missingGear.length > 0 ? "Smart Swap" : "Alt"}
        </button>
      </div>

      {/* Last Logged Performance Badge */}
      {exercise.last_log && (
        <div className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-[#ECFDF5] px-2.5 py-1 font-mono text-[11px] font-medium text-[#047857]">
          <History className="h-3 w-3 shrink-0" />
          <span>
            Last time:{" "}
            {exercise.last_log.logged_weight?.trim() || "BW"} ×{" "}
            {exercise.last_log.logged_reps || "—"}
            {exercise.last_log.logged_sets
              ? ` (${exercise.last_log.logged_sets} sets)`
              : ""}
          </span>
        </div>
      )}

      {/* Prescription Inputs: Sets / Reps / Weight / Rest */}
      <div className="mt-4 grid grid-cols-4 gap-2 text-xs">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-medium text-[#78716C]">Sets</span>
          <input
            type="number"
            min={1}
            value={exercise.sets}
            onChange={(e) =>
              onChangeLocal({ ...exercise, sets: Number(e.target.value) })
            }
            onBlur={() => onCommit(exercise)}
            className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-2.5 py-2 font-mono font-semibold tabular-nums text-[#1C1917] focus:border-[#1C1917] focus:bg-white focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-medium text-[#78716C]">
            Reps / Time
          </span>
          <input
            type="text"
            value={exercise.reps}
            onChange={(e) => onChangeLocal({ ...exercise, reps: e.target.value })}
            onBlur={() => onCommit(exercise)}
            className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-2.5 py-2 font-mono font-semibold tabular-nums text-[#1C1917] focus:border-[#1C1917] focus:bg-white focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-medium text-[#78716C]">Weight</span>
          <input
            type="text"
            placeholder="BW / kg"
            value={exercise.weight_target || ""}
            onChange={(e) =>
              onChangeLocal({ ...exercise, weight_target: e.target.value })
            }
            onBlur={() => onCommit(exercise)}
            className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-2.5 py-2 font-mono font-semibold tabular-nums text-[#1C1917] placeholder:font-sans placeholder:font-normal placeholder:text-stone-400 focus:border-[#1C1917] focus:bg-white focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-medium text-[#78716C]">
            Rest (s)
          </span>
          <input
            type="number"
            step={15}
            value={exercise.rest_seconds}
            onChange={(e) => {
              const nextRest = Number(e.target.value);
              onChangeLocal({ ...exercise, rest_seconds: nextRest });
              if (!timerRunning) {
                setTimeLeft(nextRest || 60);
                setTimerDone(false);
              }
            }}
            onBlur={() => onCommit(exercise)}
            className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-2.5 py-2 font-mono font-semibold tabular-nums text-[#1C1917] focus:border-[#1C1917] focus:bg-white focus:outline-none"
          />
        </label>
      </div>

      {/* Countdown Rest Timer */}
      <div
        className={`mt-3 flex items-center gap-3 rounded-xl border px-3 py-2 text-xs transition ${
          timerDone
            ? "border-emerald-200 bg-[#ECFDF5] text-[#047857]"
            : timerRunning
            ? "border-stone-300 bg-stone-100/70 text-[#1C1917]"
            : "border-stone-200 bg-[#FAF9F6] text-[#1C1917]"
        }`}
      >
        <span className="font-mono text-sm font-semibold tabular-nums">
          {formatSeconds(timeLeft)}
        </span>

        <button
          type="button"
          onClick={() => setTimeLeft((prev) => prev + 15)}
          className="rounded-md border border-stone-200 bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-[#78716C] hover:text-[#1C1917] active:scale-[0.98] transition"
        >
          +15s
        </button>

        <div className="flex-1 h-1 rounded-full bg-stone-200 overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${
              timerDone ? "bg-emerald-600" : "bg-[#1C1917]"
            }`}
            style={{ width: `${timerDone ? 100 : progressPct}%` }}
          />
        </div>

        <button
          type="button"
          onClick={toggleTimer}
          className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium active:scale-[0.98] transition ${
            timerRunning
              ? "bg-amber-100 text-[#92400E] hover:bg-amber-200/70"
              : "bg-[#1C1917] text-white hover:bg-stone-800"
          }`}
        >
          {timerRunning ? (
            <>
              <Pause className="h-3 w-3" /> Pause
            </>
          ) : (
            <>
              <Play className="h-3 w-3 fill-current" />{" "}
              {timeLeft === 0 ? "Restart" : "Rest"}
            </>
          )}
        </button>

        <button
          type="button"
          onClick={resetTimer}
          className="rounded-md p-1 text-[#78716C] hover:bg-stone-200/70 hover:text-[#1C1917] active:scale-[0.98] transition"
          title="Reset timer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Optional Session Notes */}
      <div className="mt-3">
        <div className="relative">
          <StickyNote className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#78716C]" />
          <input
            type="text"
            value={exercise.session_notes || ""}
            onChange={(e) =>
              onChangeLocal({ ...exercise, session_notes: e.target.value })
            }
            placeholder="Add session notes..."
            className="w-full rounded-xl border border-stone-200 bg-[#FAF9F6] py-2 pl-8 pr-3 text-xs text-[#1C1917] placeholder:text-stone-400 focus:border-[#1C1917] focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {/* Form Cues */}
      {exercise.form_cues.length > 0 && (
        <div className="mt-3.5 flex items-start gap-4 text-xs">
          <span className="shrink-0 pt-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
            Form Cues
          </span>
          <ul className="space-y-1 text-[#78716C] leading-relaxed">
            {exercise.form_cues.map((cue, idx) => (
              <li key={idx}>{cue}</li>
            ))}
          </ul>
        </div>
      )}

      {/* YouTube Link Bar */}
      <div className="mt-3.5 border-t border-stone-100 pt-3">
        {editingYt ? (
          <div className="flex gap-2">
            <input
              type="url"
              value={ytInput}
              onChange={(e) => setYtInput(e.target.value)}
              placeholder="Paste YouTube tutorial URL..."
              className="flex-1 rounded-lg border border-stone-200 bg-[#FAF9F6] px-2.5 py-1.5 text-xs text-[#1C1917] focus:border-[#1C1917] focus:bg-white focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                onCommit({ ...exercise, youtube_url: ytInput });
                setEditingYt(false);
              }}
              className="rounded-lg bg-[#1C1917] px-3 py-1.5 text-xs font-medium text-white hover:bg-stone-800 active:scale-[0.98] transition"
            >
              Save
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between text-xs">
            <a
              href={exercise.youtube_url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 font-medium text-[#1C1917] hover:text-red-600 transition-colors"
            >
              <PlayCircle className="h-4 w-4 text-red-600" />
              {embedId ? "Watch Tutorial" : "Search Form on YouTube"}
              <ExternalLink className="h-3 w-3 text-[#78716C]" />
            </a>

            <div className="flex items-center gap-3">
              {embedId && (
                <button
                  type="button"
                  onClick={() => setShowEmbed(!showEmbed)}
                  className="flex items-center gap-2 text-[#78716C] hover:text-[#1C1917]"
                >
                  <span>Inline Preview</span>
                  <span
                    className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                      showEmbed ? "bg-[#1C1917]" : "bg-stone-200"
                    }`}
                  >
                    <span
                      className={`inline-block h-3 w-3 transform rounded-full bg-white shadow-xs transition-transform ${
                        showEmbed ? "translate-x-3.5" : "translate-x-0.5"
                      }`}
                    />
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setYtInput(exercise.youtube_url || "");
                  setEditingYt(true);
                }}
                className="flex items-center gap-1 text-[#78716C] hover:text-[#1C1917]"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Link
              </button>
            </div>
          </div>
        )}

        {showEmbed && embedId && (
          <div className="mt-3 aspect-video w-full overflow-hidden rounded-xl border border-stone-200 bg-stone-100">
            <iframe
              src={`https://www.youtube.com/embed/${embedId}`}
              className="h-full w-full"
              allowFullScreen
            />
          </div>
        )}
      </div>
    </div>
  );
}
