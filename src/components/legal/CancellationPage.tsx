"use client";

import React, { useState } from "react";
import Link from "next/link";
import { MyPasses } from "@/components/account/MyPasses";
import { useLang } from "@/lib/i18n";
import { submitCancellation } from "@/lib/passes";
import { CONTACT_EMAIL } from "@/lib/site";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { CancellationRequest } from "@/types/database";

/**
 * Behind the two buttons of Disposición 954/2025. No account is asked for, and
 * the request code appears at once.
 */
export function CancellationPage({ kind }: { kind: CancellationRequest["kind"] }) {
  const { t } = useLang();
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const [hasError, setHasError] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const isWithdrawal = kind === "withdrawal";
  const title = isWithdrawal
    ? t("Cancel a purchase", "Botón de arrepentimiento")
    : t("Cancel service", "Botón de baja de servicio");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsBusy(true);
    setHasError(false);
    try {
      setCode(await submitCancellation(kind, email.trim(), message.trim()));
    } catch (err) {
      console.error("[cancellation]", err);
      setHasError(true);
    }
    setIsBusy(false);
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <h1 className="text-4xl sm:text-5xl">{title}</h1>
      <p className="mt-4 text-lg leading-relaxed">
        {isWithdrawal
          ? t(
              "Changed your mind about a pass? You can cancel the purchase within 10 days and get all your money back, as long as the pass has not been started.",
              "¿Te arrepentiste de comprar un pase? Podés cancelar la compra dentro de los 10 días y recibir todo tu dinero, siempre que el pase no se haya iniciado."
            )
          : t(
              "Passes are paid once and never renew, so there is nothing to stop paying. Use this page to end a pass early or to close your account.",
              "Los pases se pagan una sola vez y no se renuevan, así que no hay pagos que frenar. Usá esta página para terminar un pase antes de tiempo o cerrar tu cuenta."
            )}{" "}
        <Link href="/refunds" className="link">
          {t("Refund terms", "Condiciones de reembolso")}
        </Link>
      </p>

      {isWithdrawal && (
        <div className="mt-6">
          <MyPasses onlyWaiting />
        </div>
      )}

      {code ? (
        <div role="status" className="card mt-8">
          <h2 className="text-2xl">{t("We have your request", "Recibimos tu solicitud")}</h2>
          <p className="mt-3">
            {t("Your request code is", "Tu código de solicitud es")}{" "}
            <strong className="font-mono text-lg">{code}</strong>
          </p>
          <p className="mt-2 leading-relaxed">
            {t(
              `Keep it. We answer to ${email} within 24 hours.`,
              `Guardalo. Te respondemos a ${email} dentro de las 24 horas.`
            )}
          </p>
        </div>
      ) : isSupabaseConfigured() ? (
        <form onSubmit={handleSubmit} className="card mt-8 space-y-5">
          <div>
            <label htmlFor="cancel-email" className="field-label">
              {isWithdrawal
                ? t("The email you bought with", "El correo con el que compraste")
                : t("Your email", "Tu correo")}
            </label>
            <input
              id="cancel-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="field"
            />
          </div>
          <div>
            <label htmlFor="cancel-message" className="field-label">
              {t("Anything we should know (optional)", "Algo que quieras contarnos (opcional)")}
            </label>
            <textarea
              id="cancel-message"
              rows={3}
              maxLength={2000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="field"
            />
          </div>
          {hasError && (
            <p role="alert" className="error-text">
              {t("We could not save your request. Write to", "No pudimos guardar tu solicitud. Escribinos a")}{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} className="underline">{CONTACT_EMAIL}</a>.
            </p>
          )}
          <button type="submit" disabled={isBusy} className="btn btn-play btn-big">
            {isWithdrawal
              ? t("Cancel my purchase", "Cancelar mi compra")
              : t("Send my request", "Enviar mi solicitud")}
          </button>
        </form>
      ) : (
        <a
          href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(title)}`}
          className="btn btn-play btn-big mt-8"
        >
          {t("Write to us", "Escribinos")}
        </a>
      )}
    </div>
  );
}
