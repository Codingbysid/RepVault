import { supabase } from "@/lib/supabase";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

/**
 * Fetch wrapper for the RepVault FastAPI backend.
 * Attaches the user's Supabase JWT when signed in, or permits guest calls when allowGuest is true.
 */
export async function apiFetch(
  path: string,
  init: RequestInit & { allowGuest?: boolean } = {}
): Promise<Response> {
  const { allowGuest = false, ...fetchInit } = init;
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const token = session?.access_token;
  if (!token && !allowGuest) {
    throw new Error("Please sign in to use AI extraction and Smart Swap.");
  }

  const headers = new Headers(fetchInit.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...fetchInit,
    headers,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const payload = await res.json();
      if (typeof payload?.detail === "string" && payload.detail.trim()) {
        message = payload.detail;
      }
    } catch {
      // Ignore non-JSON error bodies
    }
    throw new Error(message);
  }

  return res;
}
