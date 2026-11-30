"use client";

import { memo, useCallback, useEffect, useState } from "react";
import { Workout, Exercise } from "@/types/workout";
import { hasRequiredGear } from "@/lib/equipment";
import {
  ArrowLeft,
  Check,
  Timer,
  Play,
  Pause,
  RotateCcw,
  Plus,
  PlayCircle,
  RefreshCw,
  TrendingUp,
} from "lucide-react";

function parseTopTargetRep(repsStr: string): number | null {
  const matches = repsStr.match(/\d+/g);
  if (!matches || matches.length === 0) return null;
  return Math.max(...matches.map((n) => parseInt(n, 10)));
}

function parseBestNumericWeight(
  weightStr: string
): { value: number; unit: string } | null {
  const matches = [...weightStr.matchAll(/(\d+(?:\.\d+)?)\s*(kg|lbs?|)/gi)];
  let best: { value: number; unit: string } | null = null;
  for (const m of matches) {
    const val = parseFloat(m[1]);
    if (!Number.isFinite(val) || val <= 0) continue;
    if (!best || val > best.value) {
      best = { value: val, unit: (m[2] || "kg").toLowerCase() };
    }
  }
  return best;
}

function computeOverloadNudge(
  ex: Exercise
): { label: string; nextWeight: string } | null {
  if (!ex.last_log) return null;
  const targetTop = parseTopTargetRep(ex.reps || "");
  const loggedTop = parseTopTargetRep(ex.last_log.logged_reps || "");
  const parsedWeight = parseBestNumericWeight(
    ex.last_log.logged_weight || ""
  );
  if (!targetTop || !loggedTop || !parsedWeight) return null;
  if (loggedTop < targetTop) return null;

  const isLb = parsedWeight.unit.startsWith("lb");
  const step = isLb ? 5 : 2.5;
  const nextNum = Math.round((parsedWeight.value + step) * 10) / 10;
  const unitLabel = isLb ? parsedWeight.unit : "kg";
  const nextWeight = `${nextNum}${unitLabel}`;
  return {
    label: `Try ${nextWeight}`,
    nextWeight,
  };
}

export interface SetLogRow {
  setNumber: number;
  weight: string;
  reps: string;
  done: boolean;
}

export interface CompletedExercisePayload {
  exercise: Exercise;
  setsCompleted: SetLogRow[];
  notes: string;
}

interface Props {
  workout: Workout;
  availableEquipment: string[];
  isGuest: boolean;
  onClose: () => void;
  onSwap: (exercise: Exercise) => Promise<void>;
  onFinishSession: (completed: CompletedExercisePayload[]) => Promise<void>;
}

function formatClock(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

interface ExerciseSetCardProps {
  ex: Exercise;
  rows: SetLogRow[];
  notes: string;
  missingGear: boolean;
  swapping: boolean;
  onSwap: (ex: Exercise) => void;
  onToggleDone: (ex: Exercise, setIdx: number, nextDone: boolean) => void;
  onUpdateField: (
    exId: string,
    setIdx: number,
    field: "weight" | "reps",
    value: string
  ) => void;
  onAddSet: (ex: Exercise) => void;
  onApplyOverload: (exId: string, nextWeight: string) => void;
  onNotesChange: (exId: string, value: string) => void;
}

const ExerciseSetCard = memo(function ExerciseSetCard({
  ex,
  rows,
  notes,
  missingGear,
  swapping,
  onSwap,
  onToggleDone,
  onUpdateField,
  onAddSet,
  onApplyOverload,
  onNotesChange,
}: ExerciseSetCardProps) {
  return (
    <div
      className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold text-[#1C1917]">{ex.name}</h3>
          <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
            <span className="rounded-md border border-stone-200/80 bg-[#FAF9F6] px-2 py-0.5 text-[#78716C]">
              {ex.movement_pattern}
            </span>
            {ex.last_log && (
              <span className="rounded-md border border-emerald-200 bg-[#ECFDF5] px-2 py-0.5 font-mono text-[#047857]">
                Last: {ex.last_log.logged_weight || "BW"} ×{" "}
                {ex.last_log.logged_reps || "—"}
              </span>
            )}
            {(() => {
              const nudge = computeOverloadNudge(ex);
              if (!nudge) return null;
              return (
                <button
                  type="button"
                  onClick={() =>
                    onApplyOverload(ex.id, nudge.nextWeight)
                  }
                  title="Tap to prefill unchecked sets with this target"
                  className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-[#FFFBEB] px-2 py-0.5 font-mono font-medium text-[#92400E] hover:bg-amber-100/80 active:scale-[0.98] transition"
                >
                  <TrendingUp className="h-3 w-3" />
                  {nudge.label}
                </button>
              );
            })()}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {missingGear && (
            <button
              type="button"
              onClick={() => onSwap(ex)}
              disabled={swapping}
              className="flex items-center gap-1 rounded-lg border border-amber-200 bg-[#FFFBEB] px-2 py-1 text-[11px] font-medium text-[#92400E] hover:bg-amber-100/70 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3 w-3 ${
                  swapping ? "animate-spin" : ""
                }`}
              />
              {swapping ? "Swapping..." : "Swap"}
            </button>
          )}
          <a
            href={ex.youtube_url}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg border border-stone-200 bg-white p-1.5 text-red-600 hover:bg-red-50"
            title="Watch form tutorial"
          >
            <PlayCircle className="h-4 w-4" />
          </a>
        </div>
      </div>

      {/* Set Rows */}
      <div className="space-y-1.5">
        <div className="grid grid-cols-12 gap-2 px-1 text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
          <span className="col-span-2">Set</span>
          <span className="col-span-4">Weight</span>
          <span className="col-span-4">Reps</span>
          <span className="col-span-2 text-right">Done</span>
        </div>
        {rows.map((row, idx) => (
          <div
            key={row.setNumber}
            className={`grid grid-cols-12 items-center gap-2 rounded-xl border px-2 py-1.5 transition ${
              row.done
                ? "border-emerald-200 bg-[#ECFDF5]/70"
                : "border-stone-200/80 bg-[#FAF9F6]"
            }`}
          >
            <span className="col-span-2 font-mono text-xs font-semibold text-[#78716C]">
              {row.setNumber}
            </span>
            <input
              type="text"
              placeholder="BW / kg"
              value={row.weight}
              onChange={(e) =>
                onUpdateField(ex.id, idx, "weight", e.target.value)
              }
              className="col-span-4 rounded-lg border border-stone-200 bg-white px-2 py-1 font-mono text-xs font-semibold text-[#1C1917] focus:border-[#1C1917] focus:outline-none"
            />
            <input
              type="text"
              value={row.reps}
              onChange={(e) =>
                onUpdateField(ex.id, idx, "reps", e.target.value)
              }
              className="col-span-4 rounded-lg border border-stone-200 bg-white px-2 py-1 font-mono text-xs font-semibold text-[#1C1917] focus:border-[#1C1917] focus:outline-none"
            />
            <div className="col-span-2 flex justify-end">
              <button
                type="button"
                onClick={() => onToggleDone(ex, idx, !row.done)}
                className={`flex h-7 w-7 items-center justify-center rounded-lg border transition active:scale-95 ${
                  row.done
                    ? "border-emerald-600 bg-emerald-600 text-white"
                    : "border-stone-300 bg-white text-stone-400 hover:border-stone-400"
                }`}
                aria-label={`Mark set ${row.setNumber} complete`}
              >
                <Check className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={() => onAddSet(ex)}
          className="flex items-center gap-1 text-xs font-medium text-[#78716C] hover:text-[#1C1917]"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Set
        </button>
        <input
          type="text"
          placeholder="Quick note..."
          value={notes}
          onChange={(e) => onNotesChange(ex.id, e.target.value)}
          className="w-44 sm:w-64 rounded-lg border border-stone-200 bg-[#FAF9F6] px-2.5 py-1 text-xs text-[#1C1917] placeholder:text-stone-400 focus:border-[#1C1917] focus:bg-white focus:outline-none"
        />
      </div>
    </div>
  );
});

export default function ActiveSessionView({
  workout,
  availableEquipment,
  isGuest,
  onClose,
  onSwap,
  onFinishSession,
}: Props) {
  // Initialize set-by-set rows from each exercise's prescription
  const [setMap, setSetMap] = useState<Record<string, SetLogRow[]>>(() => {
    const initial: Record<string, SetLogRow[]> = {};
    for (const ex of workout.exercises) {
      const count = Math.max(1, ex.sets || 3);
      initial[ex.id] = Array.from({ length: count }, (_, idx) => ({
        setNumber: idx + 1,
        weight: ex.weight_target || ex.last_log?.logged_weight || "",
        reps: ex.reps || "8-12",
        done: false,
      }));
    }
    return initial;
  });

  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [finishing, setFinishing] = useState(false);
  const [swappingId, setSwappingId] = useState<string | null>(null);

  // Single shared drift-free rest timer using target endTimestamp
  const [restEndAt, setRestEndAt] = useState<number | null>(null);
  const [pausedRemaining, setPausedRemaining] = useState<number>(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [restLabel, setRestLabel] = useState<string>("");

  const restRunning = restEndAt !== null;
  const restSeconds = restEndAt
    ? Math.max(0, Math.ceil((restEndAt - nowMs) / 1000))
    : pausedRemaining;

  useEffect(() => {
    if (!restEndAt) return;
    const id = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= restEndAt) {
        setRestEndAt(null);
        setPausedRemaining(0);
      }
    }, 250);
    return () => clearInterval(id);
  }, [restEndAt]);

  const startRest = useCallback((seconds: number, label: string) => {
    const start = Date.now();
    setNowMs(start);
    setPausedRemaining(0);
    setRestLabel(label);
    setRestEndAt(start + seconds * 1000);
  }, []);

  const toggleRestPause = () => {
    if (restEndAt) {
      const remaining = Math.max(0, Math.ceil((restEndAt - Date.now()) / 1000));
      setPausedRemaining(remaining);
      setRestEndAt(null);
    } else if (pausedRemaining > 0) {
      const start = Date.now();
      setNowMs(start);
      setRestEndAt(start + pausedRemaining * 1000);
    }
  };

  const resetRest = () => {
    setRestEndAt(null);
    setPausedRemaining(0);
    setRestLabel("");
  };

  const toggleSetDone = useCallback(
    (ex: Exercise, setIdx: number, nextDone: boolean) => {
      setSetMap((prev) => {
        const rows = [...(prev[ex.id] || [])];
        rows[setIdx] = { ...rows[setIdx], done: nextDone };
        return { ...prev, [ex.id]: rows };
      });

      if (nextDone) {
        startRest(ex.rest_seconds || 60, `${ex.name} · Set ${setIdx + 1}`);
      }
    },
    [startRest]
  );

  const updateSetField = useCallback(
    (
      exId: string,
      setIdx: number,
      field: "weight" | "reps",
      value: string
    ) => {
      setSetMap((prev) => {
        const rows = [...(prev[exId] || [])];
        rows[setIdx] = { ...rows[setIdx], [field]: value };
        return { ...prev, [exId]: rows };
      });
    },
    []
  );

  const addSetRow = useCallback((ex: Exercise) => {
    setSetMap((prev) => {
      const rows = prev[ex.id] || [];
      const lastNonEmptyWeight =
        [...rows].reverse().find((r) => r.weight.trim() !== "")?.weight || "";
      const lastReps =
        [...rows].reverse().find((r) => r.reps.trim() !== "")?.reps ||
        ex.reps ||
        "8-12";
      return {
        ...prev,
        [ex.id]: [
          ...rows,
          {
            setNumber: rows.length + 1,
            weight: lastNonEmptyWeight,
            reps: lastReps,
            done: false,
          },
        ],
      };
    });
  }, []);

  const applyOverloadTarget = useCallback((exId: string, nextWeight: string) => {
    setSetMap((prev) => {
      const rows = prev[exId] || [];
      return {
        ...prev,
        [exId]: rows.map((row) =>
          row.done ? row : { ...row, weight: nextWeight }
        ),
      };
    });
  }, []);

  const handleSwapClick = useCallback(
    async (ex: Exercise) => {
      setSwappingId(ex.id);
      try {
        await onSwap(ex);
      } finally {
        setSwappingId(null);
      }
    },
    [onSwap]
  );

  const handleNotesChange = useCallback((exId: string, value: string) => {
    setNotesMap((prev) => ({ ...prev, [exId]: value }));
  }, []);

  const totalDoneSets = Object.values(setMap)
    .flat()
    .filter((s) => s.done).length;

  const handleFinish = async () => {
    const payload: CompletedExercisePayload[] = workout.exercises
      .map((ex) => ({
        exercise: ex,
        setsCompleted: (setMap[ex.id] || []).filter((s) => s.done),
        notes: notesMap[ex.id] || "",
      }))
      .filter((item) => item.setsCompleted.length > 0);

    if (payload.length === 0) return;
    setFinishing(true);
    try {
      await onFinishSession(payload);
      onClose();
    } finally {
      setFinishing(false);
    }
  };

  return (
    <div className="space-y-4 pb-24">
      {/* Sticky Session Header + Shared Rest Timer */}
      <div className="sticky top-16 z-20 -mx-4 sm:-mx-6 border-b border-stone-200 bg-[#FAF9F6]/95 px-4 sm:px-6 py-3 backdrop-blur-sm">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-[#1C1917] hover:bg-stone-50 active:scale-[0.98] transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Library
          </button>

          <button
            type="button"
            disabled={finishing || totalDoneSets === 0}
            onClick={handleFinish}
            className="rounded-xl bg-[#1C1917] px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-40 active:scale-[0.98] transition"
          >
            {finishing
              ? "Saving..."
              : isGuest
              ? `Finish (${totalDoneSets} sets · Local)`
              : `Finish & Log (${totalDoneSets} sets)`}
          </button>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="truncate text-lg font-bold tracking-tight text-[#1C1917]">
            {workout.title}
          </h2>
          {restSeconds > 0 || restRunning ? (
            <div className="flex items-center gap-1.5 rounded-full border border-emerald-200 bg-[#ECFDF5] px-3 py-1 text-xs text-[#047857]">
              <Timer className="h-3.5 w-3.5" />
              <span className="font-mono font-semibold tabular-nums">
                {formatClock(restSeconds)}
              </span>
              <button
                type="button"
                onClick={toggleRestPause}
                className="p-0.5 hover:text-emerald-950"
                aria-label="Toggle rest timer"
              >
                {restRunning ? (
                  <Pause className="h-3 w-3" />
                ) : (
                  <Play className="h-3 w-3" />
                )}
              </button>
              <button
                type="button"
                onClick={resetRest}
                className="p-0.5 hover:text-emerald-950"
                aria-label="Reset rest timer"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <span className="text-xs text-[#78716C]">
              Check a set to start rest
            </span>
          )}
        </div>
        {restLabel && restSeconds > 0 && (
          <p className="mt-0.5 truncate text-[11px] text-[#78716C]">
            Resting after {restLabel}
          </p>
        )}
      </div>

      {/* Exercise Set-by-Set Cards */}
      <div className="space-y-4">
        {workout.exercises.map((ex) => (
          <ExerciseSetCard
            key={ex.id}
            ex={ex}
            rows={setMap[ex.id] || []}
            notes={notesMap[ex.id] || ""}
            missingGear={
              !hasRequiredGear(ex.equipment_required, availableEquipment)
            }
            swapping={swappingId === ex.id}
            onSwap={handleSwapClick}
            onToggleDone={toggleSetDone}
            onUpdateField={updateSetField}
            onAddSet={addSetRow}
            onApplyOverload={applyOverloadTarget}
            onNotesChange={handleNotesChange}
          />
        ))}
      </div>
    </div>
  );
}
