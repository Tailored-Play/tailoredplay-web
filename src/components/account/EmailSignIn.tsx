"use client";

import React, { useState } from "react";
import { useAuth } from "@/providers/AuthProvider";
import { sendEmailCode, verifyEmailCode } from "@/lib/store/platform-store";

/** Sign in or create an account with a code sent by email. No password. */
export function EmailSignIn({ reason }: { reason: string }) {
  const { refreshState } = useAuth();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<"email_change" | "email" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsBusy(true);
    setError(null);
    if (!kind) {
      const result = await sendEmailCode(email.trim());
      if (result.error) setError(result.error);
      else setKind(result.kind);
    } else {
      const result = await verifyEmailCode(email.trim(), code.trim(), kind);
      if (result.error) setError(result.error);
      else await refreshState();
    }
    setIsBusy(false);
  };

  const inputClass =
    "min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm text-white focus:border-indigo-500 focus:outline-none";

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-4"
    >
      <h3 className="text-sm font-bold text-indigo-300">
        Sign in with your email
      </h3>
      <p className="mt-1 text-xs text-slate-400">{reason}</p>
      <div className="mt-3 space-y-2.5">
        {!kind ? (
          <input
            type="email"
            required
            aria-label="Email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className={inputClass}
          />
        ) : (
          <>
            <p className="text-xs text-slate-300">
              We sent a code to <strong>{email}</strong>.
            </p>
            <input
              required
              aria-label="Code from the email"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Code from the email"
              className={inputClass}
            />
          </>
        )}
        {error && (
          <p role="alert" className="text-xs font-semibold text-rose-300">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={isBusy}
          className="min-h-11 w-full rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white transition hover:bg-indigo-500 disabled:opacity-50"
        >
          {isBusy ? "One moment..." : kind ? "Sign in" : "Send me a code"}
        </button>
        {kind && (
          <button
            type="button"
            onClick={() => {
              setKind(null);
              setCode("");
              setError(null);
            }}
            className="min-h-11 w-full text-xs text-slate-400 underline hover:text-slate-200"
          >
            Use another email or send a new code
          </button>
        )}
      </div>
    </form>
  );
}
