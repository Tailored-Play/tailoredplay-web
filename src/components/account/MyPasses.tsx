"use client";

import { useCallback, useEffect, useState } from "react";
import { formatArs, formatDate, useLang } from "@/lib/i18n";
import {
  canReturn,
  hasActivePass,
  listMyOrders,
  planTitle,
  startPass,
  withdrawPass,
} from "@/lib/passes";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { useAuth } from "@/providers/AuthProvider";
import { PassOrder } from "@/types/database";

const FOREVER_YEARS = 50;

/**
 * The person's passes. A bought pass waits here until it is started, and only a
 * waiting pass can be returned. `onlyWaiting` hides the history of purchases.
 */
export function MyPasses({
  onlyWaiting = false,
  onStarted,
}: {
  onlyWaiting?: boolean;
  onStarted?: () => void;
}) {
  const { lang, t } = useLang();
  const { profile, refreshState } = useAuth();
  const [orders, setOrders] = useState<PassOrder[] | null>(null);
  const [asking, setAsking] = useState<{ id: string; what: "start" | "return" } | null>(null);
  const [message, setMessage] = useState<{ text: string; isError?: boolean } | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const profileId = profile?.id;
  const isMember = isSupabaseConfigured() && profile?.is_anonymous === false;
  const load = useCallback(async () => {
    if (!isMember || !profileId) return;
    setOrders(await listMyOrders(profileId));
  }, [isMember, profileId]);

  useEffect(() => {
    // The pass date changes when a payment arrives, so look again then
    const timer = setTimeout(() => {
      load().catch((err) => console.error("[passes]", err));
    }, 0);
    return () => clearTimeout(timer);
  }, [load, profile?.ad_free_until]);

  if (!isMember || !orders) return null;

  const act = async (action: () => Promise<string>) => {
    setIsBusy(true);
    setMessage(null);
    try {
      const text = await action();
      await Promise.all([load(), refreshState()]);
      setMessage({ text });
    } catch (err) {
      console.error("[passes]", err);
      setMessage({
        text: t("That did not work. Please try again.", "No funcionó. Probá de nuevo."),
        isError: true,
      });
    }
    setAsking(null);
    setIsBusy(false);
  };

  const handleStart = (order: PassOrder) =>
    act(async () => {
      await startPass(order.id);
      onStarted?.();
      return t("Your pass is active. Have fun!", "Tu pase está activo. ¡A jugar!");
    });

  const handleReturn = (order: PassOrder) =>
    act(async () => {
      const code = await withdrawPass(order.id);
      return t(
        `Done. Your request code is ${code}. We return the full amount to the way you paid.`,
        `Listo. Tu código de solicitud es ${code}. Te devolvemos el total por el mismo medio de pago.`
      );
    });

  const waiting = orders.filter((o) => o.status === "paid" && !o.started_at);
  const history = orders.filter((o) => !waiting.includes(o));
  const until = hasActivePass(profile) ? new Date(profile!.ad_free_until!) : null;
  const isForever =
    until && until.getFullYear() - new Date().getFullYear() > FOREVER_YEARS;

  return (
    <div className="space-y-4">
      {message && (
        <p
          role={message.isError ? "alert" : "status"}
          className={message.isError ? "error-text" : "rounded-2xl bg-[#d9f5e8] p-4 font-semibold"}
        >
          {message.text}
        </p>
      )}

      {until && !onlyWaiting && (
        <p className="rounded-2xl bg-sun p-4 text-lg font-semibold">
          {isForever
            ? t("Your pass is active and never ends.", "Tu pase está activo y no vence.")
            : t(
                `Your pass is active until ${formatDate(until.toISOString(), lang)}.`,
                `Tu pase está activo hasta el ${formatDate(until.toISOString(), lang)}.`
              )}
        </p>
      )}

      {waiting.map((order) => (
        <div key={order.id} className="rounded-2xl bg-white p-5 ring-2 ring-inset ring-line">
          <h3 className="text-xl">{planTitle(order.plan_type, t)}</h3>
          <p className="mt-1 text-ink-soft">
            {t("Ready. Start it when your party begins.", "Listo. Inicialo cuando empiece tu fiesta.")}
          </p>
          {asking?.id === order.id ? (
            <div className="mt-4">
              <p className="font-semibold">
                {asking.what === "start"
                  ? Number(order.amount_ars) > 0
                    ? t(
                        "Start it now? The time begins to count, and a started pass cannot be refunded.",
                        "¿Lo iniciás ahora? Empieza a correr el tiempo, y un pase iniciado no se reembolsa."
                      )
                    : t("Start it now? The time begins to count.", "¿Lo iniciás ahora? Empieza a correr el tiempo.")
                  : t(
                      "Return this pass? You get the full amount back and lose the pass.",
                      "¿Devolvés este pase? Recibís el total y perdés el pase."
                    )}
              </p>
              <div className="mt-3 flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => (asking.what === "start" ? handleStart(order) : handleReturn(order))}
                  className="btn btn-play"
                >
                  {asking.what === "start"
                    ? t("Yes, start it", "Sí, iniciarlo")
                    : t("Yes, return it", "Sí, devolverlo")}
                </button>
                <button type="button" disabled={isBusy} onClick={() => setAsking(null)} className="btn">
                  {t("Not yet", "Todavía no")}
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
              <button
                type="button"
                onClick={() => setAsking({ id: order.id, what: "start" })}
                className="btn btn-play"
              >
                {t("Start pass", "Iniciar pase")}
              </button>
              {canReturn(order) && (
                <button
                  type="button"
                  onClick={() => setAsking({ id: order.id, what: "return" })}
                  className="link min-h-11"
                >
                  {t("Return it for a refund", "Devolverlo y recibir el dinero")}
                </button>
              )}
            </div>
          )}
        </div>
      ))}

      {!onlyWaiting && history.length > 0 && (
        <div>
          <h3 className="text-xl">{t("Purchases", "Compras")}</h3>
          <ul className="mt-2 divide-y-2 divide-line">
            {history.map((order) => (
              <li key={order.id} className="flex flex-wrap justify-between gap-x-4 py-3">
                <span>
                  <strong>{planTitle(order.plan_type, t)}</strong>
                  <span className="block text-sm text-ink-soft">
                    {formatDate(order.paid_at ?? order.created_at, lang)}
                  </span>
                </span>
                <span className="text-right">
                  {Number(order.amount_ars) > 0
                    ? formatArs(Number(order.amount_ars))
                    : t("Free", "Gratis")}
                  <span className="block text-sm text-ink-soft">
                    {order.status === "refunded"
                      ? t("Refunded", "Reembolsado")
                      : order.status === "refund_requested"
                        ? t("Refund on its way", "Reembolso en camino")
                        : t("Started", "Iniciado")}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
