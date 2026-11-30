"use client";

import { useState, useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { supabase } from "@/lib/supabase";
import { User } from "@supabase/supabase-js";
import { LogIn, LogOut, UserPlus, X, Loader2 } from "lucide-react";

type AuthMode = "signin" | "signup";

const emptySubscribe = () => () => {};
const getIsClient = () => true;
const getIsServer = () => false;

function getDisplayName(user: User | null): string {
  if (!user) return "";
  const metaName =
    (user.user_metadata?.full_name as string | undefined) ||
    (user.user_metadata?.name as string | undefined);
  if (metaName && metaName.trim()) return metaName.trim();
  return user.email?.split("@")[0] || "Athlete";
}

export default function AuthButton() {
  const [user, setUser] = useState<User | null>(null);
  const [open, setOpen] = useState(false);
  const isClient = useSyncExternalStore(
    emptySubscribe,
    getIsClient,
    getIsServer
  );
  const [mode, setMode] = useState<AuthMode>("signin");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data.user));

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (session?.user) {
        setOpen(false);
        setError(null);
        setInfoMessage(null);
        setPassword("");
        setConfirmPassword("");
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const resetFormState = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
    setInfoMessage(null);
    setPassword("");
    setConfirmPassword("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim();

    if (!cleanEmail || !password) {
      setError("Please enter both your email and password.");
      return;
    }

    if (mode === "signup") {
      if (!cleanName) {
        setError("Please enter your name.");
        return;
      }
      if (password.length < 6) {
        setError("Password must be at least 6 characters.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === "signup") {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              full_name: cleanName,
              name: cleanName,
            },
          },
        });

        if (signUpErr) {
          setError(signUpErr.message);
          return;
        }

        // If email confirmation is disabled in Supabase, session is active immediately
        if (data.session) {
          setOpen(false);
        } else {
          setInfoMessage(
            "Account created. Check your email to confirm your address, then sign in."
          );
        }
      } else {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });

        if (signInErr) {
          setError(signInErr.message);
          return;
        }

        setOpen(false);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
    window.location.reload();
  };

  if (user) {
    const displayName = getDisplayName(user);
    return (
      <div className="flex items-center gap-2">
        <span
          title={user.email || ""}
          className="hidden sm:inline max-w-[160px] truncate rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-[#1C1917]"
        >
          {displayName}
        </span>
        <button
          type="button"
          onClick={handleSignOut}
          className="flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 active:scale-[0.98] transition"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          resetFormState("signin");
          setOpen(true);
        }}
        className="flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-3.5 py-2 text-xs font-medium text-white hover:bg-stone-800 active:scale-[0.98] transition"
      >
        <LogIn className="h-3.5 w-3.5" />
        Sign In
      </button>

      {isClient &&
        open &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={mode === "signin" ? "Sign In" : "Create Account"}
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          >
            <div className="relative max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="absolute right-4 top-4 rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>

              <h2 className="text-base font-bold text-[#1C1917]">
                {mode === "signin"
                  ? "Welcome back to RepVault"
                  : "Create your RepVault account"}
              </h2>
              <p className="mt-1 text-xs text-stone-500">
                {mode === "signin"
                  ? "Sign in with your email and password to access your workouts."
                  : "Create an account with your name, email, and password."}
              </p>

              {/* Mode Switcher */}
              <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-[#FAF9F6] p-1 border border-stone-200">
                <button
                  type="button"
                  onClick={() => resetFormState("signin")}
                  className={`rounded-lg py-1.5 text-xs font-medium transition ${
                    mode === "signin"
                      ? "bg-[#1C1917] text-white shadow-2xs"
                      : "text-stone-600 hover:text-[#1C1917]"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => resetFormState("signup")}
                  className={`rounded-lg py-1.5 text-xs font-medium transition ${
                    mode === "signup"
                      ? "bg-[#1C1917] text-white shadow-2xs"
                      : "text-stone-600 hover:text-[#1C1917]"
                  }`}
                >
                  Create Account
                </button>
              </div>

              <form onSubmit={handleSubmit} className="mt-4 space-y-3 text-xs">
                {mode === "signup" && (
                  <label className="flex flex-col gap-1">
                    <span className="font-medium text-stone-700">Full Name</span>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your name"
                      autoComplete="name"
                      className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-3 py-2.5 text-sm text-[#1C1917] focus:border-[#1C1917] focus:bg-white focus:outline-none"
                    />
                  </label>
                )}

                <label className="flex flex-col gap-1">
                  <span className="font-medium text-stone-700">Email</span>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-3 py-2.5 text-sm text-[#1C1917] focus:border-[#1C1917] focus:bg-white focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-medium text-stone-700">Password</span>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === "signup" ? "At least 6 characters" : "Your password"
                    }
                    autoComplete={
                      mode === "signup" ? "new-password" : "current-password"
                    }
                    className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-3 py-2.5 text-sm text-[#1C1917] focus:border-[#1C1917] focus:bg-white focus:outline-none"
                  />
                </label>

                {mode === "signup" && (
                  <label className="flex flex-col gap-1">
                    <span className="font-medium text-stone-700">
                      Confirm Password
                    </span>
                    <input
                      type="password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      autoComplete="new-password"
                      className="rounded-xl border border-stone-200 bg-[#FAF9F6] px-3 py-2.5 text-sm text-[#1C1917] focus:border-[#1C1917] focus:bg-white focus:outline-none"
                    />
                  </label>
                )}

                {error && (
                  <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {error}
                  </p>
                )}

                {infoMessage && (
                  <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                    {infoMessage}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-[#1C1917] py-2.5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50 active:scale-[0.98] transition"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : mode === "signup" ? (
                    <>
                      <UserPlus className="h-4 w-4" />
                      Create Account
                    </>
                  ) : (
                    <>
                      <LogIn className="h-4 w-4" />
                      Sign In
                    </>
                  )}
                </button>
              </form>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
