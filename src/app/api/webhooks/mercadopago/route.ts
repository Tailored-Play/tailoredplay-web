import { NextRequest, NextResponse } from "next/server";
import {
  fetchOrder,
  isValidWebhookSignature,
  readOrderOutcome,
} from "@/lib/payments/mercadopago";
import { getSupabaseServiceAdminClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Mercado Pago calls this when an order changes. The message itself is never
 * trusted: after the signature check, the order is read from their API.
 * Any answer other than 200 makes them try again later.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  const accessToken = process.env.MERCADOPAGO_ACCESS_TOKEN;
  const supabase = getSupabaseServiceAdminClient();
  if (!secret || !accessToken || !supabase) {
    return NextResponse.json({ error: "Not set up" }, { status: 404 });
  }

  const dataId = req.nextUrl.searchParams.get("data.id") ?? "";
  if (
    !dataId ||
    !isValidWebhookSignature({
      signature: req.headers.get("x-signature"),
      requestId: req.headers.get("x-request-id"),
      dataId,
      secret,
    })
  ) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  const ignored = NextResponse.json({ ok: true, ignored: true });
  if (req.nextUrl.searchParams.get("type") !== "order") return ignored;

  try {
    // Their notices may carry the id in lowercase, but orders are only found in capitals
    const orderId = dataId.toUpperCase();
    const order = await fetchOrder(accessToken, orderId);
    const reference = order?.external_reference ?? "";
    if (!order || !UUID.test(reference)) return ignored;

    const { data: saved, error } = await supabase
      .from("pass_orders")
      .select("amount_ars")
      .eq("id", reference)
      .maybeSingle();
    if (error) throw error;
    if (!saved) return ignored;

    const outcome = readOrderOutcome(order, Number(saved.amount_ars));
    if (outcome === "mismatch") {
      console.error("[mercadopago] Amount or currency differs", dataId);
    } else if (outcome !== "waiting") {
      const result =
        outcome === "paid"
          ? await supabase.rpc("complete_pass_order", {
              p_order: reference,
              p_provider_order_id: orderId,
            })
          : await supabase.rpc("refund_pass_order", { p_order: reference });
      if (result.error) throw result.error;
    }
    return NextResponse.json({ ok: true, outcome });
  } catch (err) {
    console.error("[mercadopago]", err);
    return NextResponse.json({ error: "Try again" }, { status: 500 });
  }
}
