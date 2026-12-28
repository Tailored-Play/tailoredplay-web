import { NextRequest, NextResponse } from "next/server";
import { refundOrder } from "@/lib/payments/mercadopago";
import { requireAdminUser } from "@/lib/supabase/auth-guards";
import { getSupabaseServiceAdminClient } from "@/lib/supabase/server";

const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { status });

/** Gives the whole amount back through Mercado Pago, then takes the pass away. */
export async function POST(req: NextRequest) {
  const guard = await requireAdminUser();
  if (!guard.ok) return fail(guard.error, guard.status);

  const service = getSupabaseServiceAdminClient();
  if (!service) return fail("The server key is not set up", 503);

  const body = await req.json().catch(() => null);
  const orderId = String(body?.orderId ?? "");
  const { data: order, error } = await service
    .from("pass_orders")
    .select("id, status, amount_ars, provider_order_id")
    .eq("id", orderId)
    .maybeSingle();
  if (error || !order) return fail("Purchase not found", 404);
  if (order.status === "refunded") return NextResponse.json({ ok: true });
  if (order.status === "pending") return fail("This was never paid", 409);

  if (Number(order.amount_ars) > 0) {
    const accessToken = process.env.MERCADOPAGO_ACCESS_TOKEN;
    if (!accessToken || !order.provider_order_id) {
      return fail("Mercado Pago is not set up", 503);
    }
    try {
      await refundOrder(accessToken, order.provider_order_id, order.id);
    } catch (err) {
      console.error("[/api/admin/refund]", err);
      return fail(
        "Mercado Pago did not accept the refund. Check it in your Mercado Pago account.",
        502
      );
    }
  }

  const done = await service.rpc("refund_pass_order", { p_order: order.id });
  if (done.error) {
    console.error("[/api/admin/refund]", done.error);
    return fail("The money went back, but the pass was not removed. Press Refund again.", 500);
  }
  return NextResponse.json({ ok: true });
}
