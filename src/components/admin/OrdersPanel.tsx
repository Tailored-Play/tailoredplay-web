"use client";

import { useCallback, useEffect, useState } from "react";
import { formatArs, formatDate } from "@/lib/i18n";
import {
  answerCancellation,
  listAllOrders,
  listCancellations,
  PLAN_TITLES,
} from "@/lib/passes";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { AdminOrder, CancellationRequest } from "@/types/database";

const describeOrder = (order: AdminOrder) => {
  if (order.status === "refunded") return "Refunded";
  if (order.status === "refund_requested") return "Wants a refund";
  return order.started_at ? "Started" : "Not started";
};

/** People who want to cancel something, and every purchase. */
export function OrdersPanel() {
  const isOnline = isSupabaseConfigured();
  const [orders, setOrders] = useState<AdminOrder[] | null>(null);
  const [requests, setRequests] = useState<CancellationRequest[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const load = useCallback(async () => {
    const [nextOrders, nextRequests] = await Promise.all([
      listAllOrders(),
      listCancellations(),
    ]);
    setOrders(nextOrders);
    setRequests(nextRequests);
  }, []);

  useEffect(() => {
    if (!isOnline) return;
    const timer = setTimeout(() => {
      load().catch((e: Error) => setMessage(e.message));
    }, 0);
    return () => clearTimeout(timer);
  }, [isOnline, load]);

  if (!isOnline) {
    return <p className="card">Purchases need the online database.</p>;
  }

  const act = async (action: () => Promise<void>, done: string) => {
    setIsBusy(true);
    try {
      await action();
      await load();
      setMessage(done);
    } catch (err) {
      setMessage((err as Error).message);
    }
    setIsBusy(false);
  };

  const handleRefund = (order: AdminOrder) => {
    const who = order.email ?? order.username;
    const used = order.started_at ? " They already started this pass, so you do not have to." : "";
    if (!window.confirm(`Return ${formatArs(Number(order.amount_ars))} to ${who} and take the pass away?${used}`)) return;
    void act(async () => {
      const response = await fetch("/api/admin/refund", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id }),
      });
      if (!response.ok) throw new Error((await response.json()).error);
    }, `Refunded ${who}.`);
  };

  const handleAnswer = (request: CancellationRequest, status: "done" | "refused") => {
    const note = window.prompt(
      status === "done" ? "What did you do? (for your records)" : "Why not? (for your records)"
    );
    if (note === null) return;
    void act(
      () => answerCancellation(request.id, status, note.trim()),
      `Request ${request.code} is closed. Remember to answer ${request.email}.`
    );
  };

  const open = requests.filter((r) => r.status === "new");
  const closed = requests.filter((r) => r.status !== "new");

  return (
    <div className="space-y-10">
      {message && (
        <p role="status" className="rounded-2xl bg-sun px-4 py-3 font-semibold">{message}</p>
      )}

      <section aria-labelledby="requests-title">
        <h2 id="requests-title" className="text-3xl">Cancellation requests</h2>
        <p className="mt-1 text-ink-soft">The law gives you 24 hours to answer each one by email.</p>
        {open.length === 0 && <p className="card mt-4">Nothing to answer.</p>}
        <ul className="mt-4 space-y-3">
          {open.map((request) => {
            const order = orders?.find((o) => o.id === request.order_id);
            return (
              <li key={request.id} className="card">
                <p className="text-lg">
                  <strong>{request.email}</strong>{" "}
                  {request.kind === "withdrawal" ? "wants to cancel a purchase" : "wants to end the service"}
                </p>
                <p className="text-ink-soft">
                  {request.code}, {formatDate(request.created_at, "en")}
                  {order && `, ${PLAN_TITLES[order.plan_type]}, ${describeOrder(order).toLowerCase()}`}
                </p>
                {request.message && <p className="mt-2 whitespace-pre-line">{request.message}</p>}
                <div className="mt-4 flex flex-wrap gap-3">
                  {order && order.status !== "refunded" && (
                    <button type="button" disabled={isBusy} onClick={() => handleRefund(order)} className="btn btn-play btn-small">
                      Refund {formatArs(Number(order.amount_ars))}
                    </button>
                  )}
                  <a href={`mailto:${request.email}?subject=${encodeURIComponent(`TailoredPlay ${request.code}`)}`} className="btn btn-sun btn-small">
                    Write to them
                  </a>
                  <button type="button" disabled={isBusy} onClick={() => handleAnswer(request, "done")} className="btn btn-small">
                    Mark as done
                  </button>
                  <button type="button" disabled={isBusy} onClick={() => handleAnswer(request, "refused")} className="btn btn-small">
                    Refuse
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        {closed.length > 0 && (
          <details className="mt-4">
            <summary className="flex min-h-11 cursor-pointer items-center font-semibold">
              Closed requests ({closed.length})
            </summary>
            <ul className="divide-y-2 divide-line">
              {closed.map((r) => (
                <li key={r.id} className="py-2">
                  {r.code}, {r.email}, {r.status}
                  {r.answer && `. ${r.answer}`}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section aria-labelledby="orders-title">
        <h2 id="orders-title" className="text-3xl">Purchases</h2>
        {orders?.length === 0 && <p className="card mt-4">Nobody has a purchase yet.</p>}
        <ul className="mt-4 divide-y-2 divide-line rounded-3xl bg-white px-5">
          {orders?.map((order) => (
            <li key={order.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3">
              <span className="min-w-56 flex-1">
                <strong>{order.email ?? order.username}</strong>
                <span className="block text-ink-soft">
                  {PLAN_TITLES[order.plan_type]}, {formatDate(order.paid_at ?? order.created_at, "en")}
                </span>
              </span>
              <span className="w-28 font-semibold">
                {Number(order.amount_ars) > 0 ? formatArs(Number(order.amount_ars)) : "Free"}
              </span>
              <span className="w-32">{describeOrder(order)}</span>
              {order.status !== "refunded" && Number(order.amount_ars) > 0 ? (
                <button type="button" disabled={isBusy} onClick={() => handleRefund(order)} className="btn btn-small">
                  Refund
                </button>
              ) : (
                <span className="w-20" />
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
