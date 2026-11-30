"use client";

import { useState, useEffect } from "react";
import { Exercise } from "@/types/workout";
import { getMissingGear, normalizeEquipment } from "@/lib/equipment";
import {
  PlayCircle,
  RefreshCw,
  CheckCircle2,
  Circle,
  Edit3,
  ExternalLink,
  Timer,
  Play,
  Pause,
  RotateCcw,
  StickyNote,
  History,
} from "lucide-react";

interface Props {
  exercise: Exercise;
  availableEquipment: string[];
  onChangeLocal: (updated: Exercise) => void;
  onCommit: (updated: Exercise) => Promise<void> | void;
  onSwap: (exercise: Exercise) => Promise<void>;
}

function getYouTubeEmbedId(url: string): string | null {
  const match = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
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
      className={`rounded-xl border p-4 transition ${
        exercise.completed
          ? "border-emerald-500/40 bg-emerald-950/20"
          : "border-zinc-800 bg-zinc-900/70"
      }`}
    >
      {/* Header Row */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() =>
              onChangeLocal({ ...exercise, completed: !exercise.completed })
            }
            className="mt-1 text-zinc-400 hover:text-emerald-400"
            title="Mark complete for this session"
          >
            {exercise.completed ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
            ) : (
              <Circle className="h-5 w-5" />
            )}
          </button>
          <div>
            <h3
              className={`font-semibold text-base ${
                exercise.completed ? "line-through text-zinc-500" : "text-zinc-100"
              }`}
            >
              {exercise.name}
            </h3>
            <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
              <span className="rounded bg-indigo-500/20 px-2 py-0.5 text-indigo-300">
                {exercise.modality}
              </span>
              <span className="rounded bg-zinc-800 px-2 py-0.5 text-zinc-300">
                {exercise.movement_pattern}
              </span>
              {exercise.equipment_required.map((eq) => (
                <span
                  key={eq}
                  className={`rounded px-2 py-0.5 ${
                    missingGearSet.has(normalizeEquipment(eq))
                      ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                      : "bg-zinc-800/80 text-zinc-400"
                  }`}
                >
                  {eq}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Smart Swap Button */}
        <button
          type="button"
          onClick={handleSwapClick}
          disabled={swapping}
          className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
            missingGear.length > 0
              ? "bg-amber-500 text-zinc-950 hover:bg-amber-400"
              : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
          }`}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${swapping ? "animate-spin" : ""}`} />
          {missingGear.length > 0 ? "Smart Swap" : "Alt"}
        </button>
      </div>

      {/* Last Logged Performance Badge */}
      {exercise.last_log && (
        <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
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
          <span className="text-zinc-500">Sets</span>
          <input
            type="number"
            min={1}
            value={exercise.sets}
            onChange={(e) =>
              onChangeLocal({ ...exercise, sets: Number(e.target.value) })
            }
            onBlur={() => onCommit(exercise)}
            className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-zinc-100"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-zinc-500">Reps / Time</span>
          <input
            type="text"
            value={exercise.reps}
            onChange={(e) => onChangeLocal({ ...exercise, reps: e.target.value })}
            onBlur={() => onCommit(exercise)}
            className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-zinc-100"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-zinc-500">Weight</span>
          <input
            type="text"
            placeholder="BW / kg"
            value={exercise.weight_target || ""}
            onChange={(e) =>
              onChangeLocal({ ...exercise, weight_target: e.target.value })
            }
            onBlur={() => onCommit(exercise)}
            className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-zinc-100"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-zinc-500">Rest (s)</span>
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
            className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-zinc-100"
          />
        </label>
      </div>

      {/* Countdown Rest Timer */}
      <div
        className={`mt-3 flex items-center justify-between rounded-lg border px-3 py-2 text-xs transition ${
          timerDone
            ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
            : timerRunning
            ? "border-indigo-500/50 bg-indigo-500/10 text-indigo-200"
            : "border-zinc-800/90 bg-zinc-950/60 text-zinc-300"
        }`}
      >
        <div className="flex items-center gap-2">
          <Timer className="h-3.5 w-3.5 shrink-0" />
          <span className="font-mono text-sm font-semibold tabular-nums">
            {formatSeconds(timeLeft)}
          </span>
          {timerDone && (
            <span className="text-[11px] font-medium text-emerald-300">
              Rest complete!
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTimeLeft((prev) => prev + 15)}
            className="rounded-md bg-zinc-800 px-2 py-1 text-[11px] font-medium text-zinc-300 hover:bg-zinc-700"
          >
            +15s
          </button>
          <button
            type="button"
            onClick={toggleTimer}
            className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
              timerRunning
                ? "bg-amber-500/20 text-amber-300 hover:bg-amber-500/30"
                : "bg-indigo-600 text-white hover:bg-indigo-500"
            }`}
          >
            {timerRunning ? (
              <>
                <Pause className="h-3 w-3" /> Pause
              </>
            ) : (
              <>
                <Play className="h-3 w-3" /> {timeLeft === 0 ? "Restart" : "Rest"}
              </>
            )}
          </button>
          <button
            type="button"
            onClick={resetTimer}
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
            title="Reset timer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Optional Session Notes */}
      <div className="mt-3">
        <div className="relative">
          <StickyNote className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-500" />
          <input
            type="text"
            value={exercise.session_notes || ""}
            onChange={(e) =>
              onChangeLocal({ ...exercise, session_notes: e.target.value })
            }
            placeholder="Session notes (e.g., felt easy, pause at bottom, bump +2.5kg next time)..."
            className="w-full rounded-lg border border-zinc-800/90 bg-zinc-950/70 py-2 pl-8 pr-3 text-xs text-zinc-200 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Form Cues */}
      {exercise.form_cues.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs text-zinc-400 list-disc list-inside">
          {exercise.form_cues.map((cue, idx) => (
            <li key={idx}>{cue}</li>
          ))}
        </ul>
      )}

      {/* YouTube Link Bar */}
      <div className="mt-3 border-t border-zinc-800/80 pt-3">
        {editingYt ? (
          <div className="flex gap-2">
            <input
              type="url"
              value={ytInput}
              onChange={(e) => setYtInput(e.target.value)}
              placeholder="Paste YouTube tutorial URL..."
              className="flex-1 rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-100"
            />
            <button
              type="button"
              onClick={() => {
                onCommit({ ...exercise, youtube_url: ytInput });
                setEditingYt(false);
              }}
              className="rounded-md bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-500"
            >
              Save
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-3">
              <a
                href={exercise.youtube_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 font-medium text-red-400 hover:text-red-300"
              >
                <PlayCircle className="h-4 w-4" />
                {embedId ? "Watch Tutorial" : "Search Form on YouTube"}
                <ExternalLink className="h-3 w-3" />
              </a>
              {embedId && (
                <button
                  type="button"
                  onClick={() => setShowEmbed(!showEmbed)}
                  className="text-zinc-400 underline hover:text-zinc-200"
                >
                  {showEmbed ? "Hide Preview" : "Inline Preview"}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setYtInput(exercise.youtube_url || "");
                setEditingYt(true);
              }}
              className="flex items-center gap-1 text-zinc-500 hover:text-zinc-300"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit Link
            </button>
          </div>
        )}

        {showEmbed && embedId && (
          <div className="mt-3 aspect-video w-full overflow-hidden rounded-lg border border-zinc-800">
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
