"use client";

import React, { useState } from "react";
import { GoogleButton } from "@/components/account/GoogleButton";
import { useLang } from "@/lib/i18n";
import { sendEmailCode, verifyEmailCode } from "@/lib/store/platform-store";
import { useAuth } from "@/providers/AuthProvider";

/** Sign in or create an account, with Google or with a code sent by email. No password. */
export function SignIn({ reason }: { reason: string }) {
  const { profile, refreshState } = useAuth();
  const { t } = useLang();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<"email_change" | "email" | null>(null);
  const [hasError, setHasError] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsBusy(true);
    setHasError(false);
    const sent = kind ? null : await sendEmailCode(email.trim());
    const result =
      sent ?? (await verifyEmailCode(email.trim(), code.trim(), kind ?? "email"));
    if (result.error) {
      console.error("[sign-in]", result.error);
      setHasError(true);
    } else if (sent) {
      setKind(sent.kind);
    } else {
      await refreshState();
    }
    setIsBusy(false);
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-md rounded-3xl bg-surface p-5">
      <h2 className="text-xl">{t("Sign in", "Entrá a tu cuenta")}</h2>
      <p className="mt-1 text-ink-soft">{reason}</p>
      {!kind && <GoogleButton />}
      <div className="mt-4 space-y-3">
        {!kind ? (
          <input
            type="email"
            required
            aria-label={t("Email", "Correo")}
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t("you@example.com", "vos@ejemplo.com")}
            className="field"
          />
        ) : (
          <>
            <p>
              {t("We sent a code to", "Enviamos un código a")} <strong>{email}</strong>.
            </p>
            <input
              required
              aria-label={t("Code from the email", "Código del correo")}
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="field"
            />
          </>
        )}
        {hasError && (
          <p role="alert" className="error-text">
            {kind
              ? t("That code did not work. Check it or ask for a new one.", "Ese código no funcionó. Revisalo o pedí uno nuevo.")
              : t("We could not send the code. Check the address and try again in a minute.", "No pudimos enviar el código. Revisá la dirección y probá en un minuto.")}
          </p>
        )}
        <button type="submit" disabled={isBusy || !profile} className="btn btn-play w-full">
          {isBusy
            ? t("One moment...", "Un momento...")
            : kind
              ? t("Sign in", "Entrar")
              : t("Send me a code", "Enviarme un código")}
        </button>
        {kind && (
          <button
            type="button"
            onClick={() => {
              setKind(null);
              setCode("");
              setHasError(false);
            }}
            className="link min-h-11 w-full"
          >
            {t("Use another email or send a new code", "Usar otro correo o enviar un código nuevo")}
          </button>
        )}
      </div>
    </form>
  );
}
