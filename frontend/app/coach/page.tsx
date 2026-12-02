"use client";

import { useState, useRef } from "react";
import { useWorkouts } from "@/hooks/useWorkouts";
import { apiFetch } from "@/lib/api";
import { Exercise, Workout } from "@/types/workout";
import TopNav from "@/components/TopNav";
import BottomNav from "@/components/BottomNav";
import {
  Send,
  ImagePlus,
  Sparkles,
  Check,
  Loader2,
  X,
  Dumbbell,
} from "lucide-react";

interface ProposedExercise {
  name: string;
  modality: string;
  movement_pattern: string;
  equipment_required?: string[];
  sets: number;
  reps: string;
  weight_target?: string;
  rest_seconds: number;
  rpe?: string;
  form_cues?: string[];
  youtube_url?: string;
}

interface ProposedWorkout {
  title: string;
  modality: string;
  estimated_minutes: number;
  exercises: ProposedExercise[];
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  imagePreviews?: string[];
  proposedWorkout?: ProposedWorkout | null;
  saved?: boolean;
}

const QUICK_PROMPTS = [
  "Build a 45-min workout from my saved exercises using only my available gear",
  "What should I train today based on my recent history?",
  "Turn these screenshots into a structured routine for my equipment",
];

function buildAccountContext(equipment: string[], workouts: Workout[]) {
  return {
    available_equipment: equipment,
    saved_workouts: workouts.slice(0, 12).map((workout) => ({
      title: workout.title,
      modality: workout.modality,
      estimated_minutes: workout.estimated_minutes,
      exercises: workout.exercises.slice(0, 8).map((ex) => ({
        name: ex.name,
        modality: ex.modality,
        movement_pattern: ex.movement_pattern,
        equipment_required: ex.equipment_required,
        sets: ex.sets,
        reps: ex.reps,
        weight_target: ex.weight_target ?? "",
        last_log: ex.last_log
          ? {
              logged_sets: ex.last_log.logged_sets,
              logged_reps: ex.last_log.logged_reps,
              logged_weight: ex.last_log.logged_weight,
              completed_at: ex.last_log.completed_at,
            }
          : null,
      })),
    })),
  };
}

function toSaveInput(plan: ProposedWorkout) {
  const exercises: Omit<Exercise, "id">[] = plan.exercises.map((ex) => ({
    name: ex.name,
    modality: ex.modality,
    movement_pattern: ex.movement_pattern,
    equipment_required:
      ex.equipment_required && ex.equipment_required.length > 0
        ? ex.equipment_required
        : ["Bodyweight"],
    sets: ex.sets,
    reps: ex.reps,
    weight_target: ex.weight_target ?? "",
    rest_seconds: ex.rest_seconds,
    rpe: ex.rpe ?? "",
    form_cues: ex.form_cues ?? [],
    youtube_url: ex.youtube_url || "",
  }));

  return {
    title: plan.title,
    modality: plan.modality,
    estimated_minutes: plan.estimated_minutes,
    exercises,
  };
}

export default function CoachPage() {
  const { userId, workouts, availableEquipment, loadingData, saveWorkout } =
    useWorkouts();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const signedIn = Boolean(userId);

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if ((!text && files.length === 0) || sending || !signedIn) return;

    const previews = files.map((file) => URL.createObjectURL(file));
    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: text || "Build a workout plan from these screenshots.",
      imagePreviews: previews,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    const filesToSend = [...files];
    setFiles([]);
    setSending(true);
    setSaveError(null);

    try {
      const formData = new FormData();
      formData.append("message", userMsg.content);
      formData.append(
        "history_json",
        JSON.stringify(
          messages.map((message) => ({
            role: message.role,
            content: message.content,
          }))
        )
      );
      formData.append(
        "user_context_json",
        JSON.stringify(buildAccountContext(availableEquipment, workouts))
      );
      filesToSend.forEach((file) => formData.append("files", file));

      const res = await apiFetch("/api/chat", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: data.reply,
          proposedWorkout: data.proposed_workout || null,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content:
            err instanceof Error ? err.message : "Could not reach Coach.",
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSaveProposed = async (msg: ChatMessage) => {
    if (!msg.proposedWorkout || !signedIn) return;
    setSavingId(msg.id);
    setSaveError(null);
    try {
      await saveWorkout(toSaveInput(msg.proposedWorkout));
      setMessages((prev) =>
        prev.map((item) =>
          item.id === msg.id ? { ...item, saved: true } : item
        )
      );
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "Could not save that plan."
      );
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1C1917]">
      <TopNav />

      <main className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-3xl flex-col px-4 sm:px-6 pt-7 pb-40 md:pb-28">
        <div className="mb-5">
          <p className="inline-flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-widest text-[#78716C]">
            <span className="h-px w-4 bg-stone-400" />
            Your library, in the conversation
          </p>
          <h1 className="mt-1.5 flex items-center gap-2 text-3xl font-bold tracking-tight text-[#1C1917]">
            <Sparkles className="h-6 w-6 text-emerald-700" />
            Ask Coach.
          </h1>
          <p className="mt-1 text-sm text-[#78716C]">
            {signedIn
              ? `Using ${workouts.length} saved workout${workouts.length === 1 ? "" : "s"} and ${availableEquipment.length} piece${availableEquipment.length === 1 ? "" : "s"} of gear.`
              : "Sign in to plan from your saved exercises and training history."}
          </p>
        </div>

        {!loadingData && !signedIn && (
          <div className="mb-4 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-xs text-[#78716C]">
            <span className="font-medium text-[#1C1917]">Sign in with your email</span>{" "}
            to build a plan from your pantry, saved exercises, and recent logs.
          </div>
        )}

        <div className="flex-1 space-y-4">
          {messages.length === 0 && (
            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
              <p className="text-sm font-medium text-[#1C1917]">
                Build a routine from your saved exercises, adapt screenshots from another program, or plan today.
              </p>
              <div className="mt-3 flex flex-col gap-2">
                {QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={!signedIn || sending}
                    onClick={() => handleSend(prompt)}
                    className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-3 py-2 text-left text-xs text-[#1C1917] hover:border-stone-400 disabled:opacity-50 transition"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap ${
                  msg.role === "user"
                    ? "bg-[#1C1917] text-white"
                    : "border border-stone-200 bg-white text-[#1C1917] shadow-[0_1px_2px_rgba(28,25,23,0.04)]"
                }`}
              >
                {msg.imagePreviews && msg.imagePreviews.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-2">
                    {msg.imagePreviews.map((src) => (
                      // Blob previews are local and short-lived; next/image cannot load them.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={src}
                        src={src}
                        alt="Attached screenshot"
                        className="h-20 w-20 rounded-lg object-cover border border-white/20"
                      />
                    ))}
                  </div>
                )}
                {msg.content}

                {msg.proposedWorkout && (
                  <div className="mt-3 rounded-xl border border-emerald-200 bg-[#ECFDF5] p-3 text-xs text-[#1C1917]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold flex items-center gap-1.5">
                          <Dumbbell className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                          <span className="truncate">{msg.proposedWorkout.title}</span>
                        </p>
                        <p className="mt-0.5 text-[#78716C]">
                          {msg.proposedWorkout.modality} · ~
                          {msg.proposedWorkout.estimated_minutes} min ·{" "}
                          {msg.proposedWorkout.exercises.length} exercises
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={msg.saved || savingId === msg.id || !signedIn}
                        onClick={() => handleSaveProposed(msg)}
                        className="flex shrink-0 items-center gap-1.5 rounded-lg bg-[#1C1917] px-3 py-2 text-xs font-semibold text-white hover:bg-stone-800 disabled:bg-emerald-700 transition"
                      >
                        {savingId === msg.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : msg.saved ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Saved
                          </>
                        ) : (
                          "Save to Library"
                        )}
                      </button>
                    </div>
                    <ul className="mt-2 space-y-1 border-t border-emerald-200/80 pt-2 text-[#78716C]">
                      {msg.proposedWorkout.exercises.map((ex, idx) => (
                        <li key={`${ex.name}-${idx}`}>
                          <span className="font-medium text-[#1C1917]">{ex.name}</span>
                          {" — "}
                          {ex.sets} × {ex.reps}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          ))}

          {sending && (
            <div className="inline-flex items-center gap-2 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-xs text-[#78716C]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Coach is reading your library and planning.
            </div>
          )}

          {saveError && (
            <p className="text-xs text-red-600">{saveError}</p>
          )}
        </div>

        <div className="sticky bottom-20 md:bottom-4 mt-4 rounded-2xl border border-stone-200 bg-white p-2.5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
          {files.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-2 px-1">
              {files.map((file, idx) => (
                <span
                  key={`${file.name}-${idx}`}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#FAF9F6] px-2 py-1 text-[11px] text-[#1C1917]"
                >
                  {file.name}
                  <button
                    type="button"
                    aria-label={`Remove ${file.name}`}
                    onClick={() =>
                      setFiles((prev) => prev.filter((_, i) => i !== idx))
                    }
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="flex items-end gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                const selected = Array.from(e.target.files || []).slice(0, 4);
                setFiles((prev) => [...prev, ...selected].slice(0, 4));
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={!signedIn}
              className="rounded-xl border border-stone-200 bg-[#FAF9F6] p-2.5 text-[#78716C] hover:bg-stone-100 disabled:opacity-40"
              title="Attach screenshots"
            >
              <ImagePlus className="h-4 w-4" />
            </button>
            <textarea
              rows={1}
              value={input}
              disabled={!signedIn}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder={
                signedIn
                  ? "Ask Coach, or attach screenshots to build a plan..."
                  : "Sign in to talk to Coach"
              }
              className="max-h-28 flex-1 resize-none bg-transparent py-2 text-sm text-[#1C1917] placeholder:text-stone-400 focus:outline-none disabled:opacity-60"
            />
            <button
              type="button"
              disabled={!signedIn || sending || (!input.trim() && files.length === 0)}
              onClick={() => handleSend()}
              className="rounded-xl bg-[#1C1917] p-2.5 text-white hover:bg-stone-800 disabled:opacity-40"
              aria-label="Send"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </div>
      </main>

      <BottomNav />
    </div>
  );
}
