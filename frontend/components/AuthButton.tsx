"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { User } from "@supabase/supabase-js";
import { LogIn, LogOut, Mail, X, Loader2, CheckCircle2 } from "lucide-react";

function getInitials(email: string | undefined): string {
  if (!email) return "RV";
  const local = email.split("@")[0] || "RV";
  return local.slice(0, 2).toUpperCase();
}

export default function AuthButton() {
  const [user, setUser] = useState<User | null>(null);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data.user));

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (session?.user) {
        setOpen(false);
        setSent(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleSendMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;

    setSending(true);
    setError(null);

    const { error: authErr } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        emailRedirectTo: window.location.origin,
      },
    });

    setSending(false);
    if (authErr) {
      setError(authErr.message);
    } else {
      setSent(true);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    window.location.reload();
  };

  if (user) {
    return (
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-2 rounded-full border border-stone-200 bg-white py-1 pl-1.5 pr-3 shadow-2xs">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1C1917] text-[11px] font-semibold text-white">
            {getInitials(user.email)}
          </span>
          <span className="hidden sm:inline max-w-[140px] truncate text-xs font-medium text-[#1C1917]">
            {user.email}
          </span>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-[#78716C] hover:border-stone-300 hover:text-[#1C1917] active:scale-[0.98] transition"
          title="Sign Out"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Sign Out</span>
        </button>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setSent(false);
          setError(null);
        }}
        className="flex items-center gap-1.5 rounded-full bg-[#1C1917] px-4 py-2 text-xs font-medium text-white hover:bg-stone-800 active:scale-[0.98] transition"
      >
        <LogIn className="h-3.5 w-3.5" />
        Sign In
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/35 p-4 backdrop-blur-xs">
          <div className="relative w-full max-w-sm rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="absolute right-4 top-4 rounded-lg p-1 text-[#78716C] hover:bg-stone-100 hover:text-[#1C1917]"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>

            <h2 className="text-base font-semibold text-[#1C1917]">
              Sign in to RepVault
            </h2>
            <p className="mt-1 text-xs text-[#78716C]">
              We&apos;ll email you a one-click magic link to sync your workouts and equipment pantry.
            </p>

            {sent ? (
              <div className="mt-5 rounded-xl border border-emerald-200 bg-[#ECFDF5] p-4 text-center">
                <CheckCircle2 className="mx-auto h-6 w-6 text-[#047857]" />
                <p className="mt-2 text-sm font-medium text-[#047857]">
                  Check your inbox
                </p>
                <p className="mt-1 text-xs text-emerald-800/80">
                  Magic link sent to <span className="font-medium text-[#1C1917]">{email}</span>.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSendMagicLink} className="mt-4 space-y-3">
                <div className="relative">
                  <Mail className="absolute left-3 top-2.5 h-4 w-4 text-[#78716C]" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-stone-200 bg-[#FAF9F6] py-2 pl-9 pr-3 text-sm text-[#1C1917] placeholder:text-stone-400 focus:border-[#1C1917] focus:outline-none"
                  />
                </div>

                {error && (
                  <p className="text-xs text-red-600">{error}</p>
                )}

                <button
                  type="submit"
                  disabled={sending}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1C1917] py-2.5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50 active:scale-[0.98] transition"
                >
                  {sending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    "Send Magic Link"
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
