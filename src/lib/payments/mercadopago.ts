import crypto from "node:crypto";

const API = "https://api.mercadopago.com/v1/orders";

export interface MercadoPagoOrder {
  id?: string;
  status?: string;
  status_detail?: string;
  external_reference?: string;
  total_amount?: string | number;
  currency?: string;
  currency_id?: string;
  checkout_url?: string;
  transactions?: { chargebacks?: unknown[] };
}

/**
 * Same check as WebhookSignatureValidator in Mercado Pago's official SDK 3.7. Their
 * guide says ids with letters are signed in lowercase, so both spellings are accepted.
 */
export function isValidWebhookSignature(params: {
  signature: string | null;
  requestId: string | null;
  dataId: string;
  secret: string;
}): boolean {
  const parts = new Map(
    (params.signature ?? "").split(",").map((part) => {
      const [key, ...value] = part.split("=");
      return [key.trim().toLowerCase(), value.join("=").trim()] as const;
    })
  );
  const ts = parts.get("ts");
  const received = parts.get("v1");
  if (!ts || !/^\d+$/.test(ts) || !received) return false;

  const actual = Buffer.from(received);
  return [params.dataId, params.dataId.toLowerCase()].some((id) => {
    const manifest =
      `id:${id};` +
      (params.requestId ? `request-id:${params.requestId};` : "") +
      `ts:${ts};`;
    const expected = Buffer.from(
      crypto.createHmac("sha256", params.secret).update(manifest).digest("hex")
    );
    return (
      expected.length === actual.length &&
      crypto.timingSafeEqual(expected, actual)
    );
  });
}

/** What an order fetched from Mercado Pago means for the pass it pays for. */
export function readOrderOutcome(
  order: MercadoPagoOrder,
  expectedArs: number
): "paid" | "refunded" | "waiting" | "mismatch" {
  if (order.status === "refunded" || order.transactions?.chargebacks?.length) {
    return "refunded";
  }
  // A partial refund keeps the pass
  const isPaid =
    order.status === "processed" &&
    (order.status_detail === "accredited" ||
      order.status_detail === "partially_refunded");
  if (!isPaid) return "waiting";

  const currency = order.currency ?? order.currency_id;
  return currency === "ARS" && Number(order.total_amount) === expectedArs
    ? "paid"
    : "mismatch";
}

export async function createCheckout(params: {
  accessToken: string;
  orderId: string;
  title: string;
  amountArs: number;
  email: string;
  returnUrl: string;
}): Promise<{ id: string; checkoutUrl: string }> {
  const amount = params.amountArs.toFixed(2);
  const returnTo = (result: string) => {
    const url = new URL(params.returnUrl);
    url.searchParams.set("pass", result);
    return url.toString();
  };

  const response = await fetch(API, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      "Content-Type": "application/json",
      "X-Idempotency-Key": params.orderId,
    },
    body: JSON.stringify({
      type: "online",
      processing_mode: "manual",
      external_reference: params.orderId,
      total_amount: amount,
      payer: { email: params.email },
      items: [{ title: params.title, unit_price: amount, quantity: 1 }],
      config: {
        online: {
          success_url: returnTo("paid"),
          pending_url: returnTo("pending"),
          failure_url: returnTo("failed"),
          auto_return: "approved",
        },
      },
    }),
  });
  if (!response.ok) {
    throw new Error(
      `Mercado Pago refused the order (${response.status}): ${(await response.text()).slice(0, 500)}`
    );
  }
  const order = (await response.json()) as MercadoPagoOrder;
  if (!order.id || !order.checkout_url?.startsWith("https://")) {
    throw new Error("Mercado Pago returned no checkout address");
  }
  return { id: order.id, checkoutUrl: order.checkout_url };
}

export async function fetchOrder(
  accessToken: string,
  id: string
): Promise<MercadoPagoOrder | null> {
  const response = await fetch(`${API}/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Mercado Pago answered ${response.status}`);
  return (await response.json()) as MercadoPagoOrder;
}

/**
 * Returns the whole amount. The key makes a second press harmless. It must differ from
 * the key that created the order: Mercado Pago accepts each key only once.
 */
export async function refundOrder(
  accessToken: string,
  id: string
): Promise<void> {
  const response = await fetch(`${API}/${encodeURIComponent(id)}/refund`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "X-Idempotency-Key": `refund-${id}`,
    },
  });
  if (response.ok) return;
  const reason = (await response.text()).slice(0, 500);
  // It may have been refunded already, from the Mercado Pago account
  const order = await fetchOrder(accessToken, id);
  if (order?.status === "refunded") return;
  throw new Error(`Mercado Pago refused the refund (${response.status}): ${reason}`);
}
