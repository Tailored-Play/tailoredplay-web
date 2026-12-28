"use client";

import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const CALLBACK_PATH = "/auth/callback";
// Kept in this tab while the person is at Google
const BACK_KEY = "tp_google_back";
const STEP_KEY = "tp_google_step";

let isOn: Promise<boolean> | null = null;

/** Asks Supabase once whether Google is turned on, so the button never leads nowhere. */
export function isGoogleSignInOn(): Promise<boolean> {
  if (!getSupabaseBrowserClient()) return Promise.resolve(false);
  isOn ??= fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
    headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! },
  })
    .then((response) => response.json())
    .then((settings) => settings.external?.google === true)
    .catch(() => {
      isOn = null;
      return false;
    });
  return isOn;
}

/** Opens Google. The guest keeps their name, points and parties under the new account. */
export async function startGoogleSignIn(): Promise<{ error?: string }> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return { error: "Sign-in needs the online version." };

  sessionStorage.setItem(BACK_KEY, window.location.pathname + window.location.search);
  sessionStorage.setItem(STEP_KEY, "link");
  const { error } = await supabase.auth.linkIdentity({
    provider: "google",
    options: { redirectTo: window.location.origin + CALLBACK_PATH },
  });
  return { error: error?.message };
}

export type GoogleResult =
  | { kind: "signed_in" | "canceled"; back: string }
  | { kind: "leaving" }
  | { kind: "failed"; error: string };

/** Runs on the page Google returns to. */
export async function finishGoogleSignIn(): Promise<GoogleResult> {
  // Read before Supabase starts, because it cleans the address
  const params = new URLSearchParams(window.location.search);
  new URLSearchParams(window.location.hash.slice(1)).forEach((value, key) => params.set(key, value));
  const back = sessionStorage.getItem(BACK_KEY) ?? "/account";
  const step = sessionStorage.getItem(STEP_KEY);
  sessionStorage.removeItem(STEP_KEY);

  const supabase = getSupabaseBrowserClient();
  if (!supabase) return { kind: "failed", error: "Sign-in needs the online version." };

  // This person already has an account, so sign in to it instead of linking the
  // guest. Supabase joins an email account with the same verified address.
  const code = params.get("error_code") ?? "";
  if (step === "link" && ["identity_already_exists", "email_exists"].includes(code)) {
    sessionStorage.setItem(STEP_KEY, "sign_in");
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin + CALLBACK_PATH },
    });
    return error ? { kind: "failed", error: error.message } : { kind: "leaving" };
  }
  if (params.get("error") === "access_denied" && !code) return { kind: "canceled", back };
  if (params.has("error")) {
    return { kind: "failed", error: `${code} ${params.get("error_description") ?? ""}` };
  }

  // Waits until Supabase has turned the code in the address into a session
  const { data } = await supabase.auth.getSession();
  if (!data.session || data.session.user.is_anonymous) {
    return { kind: "failed", error: "Google returned without a session." };
  }
  return { kind: "signed_in", back };
}
