import { NextRequest, NextResponse } from "next/server";
import { createCheckout } from "@/lib/payments/mercadopago";
import { PLAN_TITLES } from "@/lib/passes";
import { isSellerKnown } from "@/lib/site";
import {
  getSupabaseServerClient,
  getSupabaseServiceAdminClient,
} from "@/lib/supabase/server";
import { PassOrder, PassQuote, PlanType } from "@/types/database";

const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { status });

/**
 * Starts a pass purchase. Free codes work at any time; real payments need
 * PAYMENTS_ENABLED=true. The database works out the price.
 */
export async function POST(req: NextRequest) {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return fail("Passes are not available here", 404);

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user?.email || auth.user.is_anonymous) {
    return fail("Sign in with your email first", 401);
  }

  const body = await req.json().catch(() => null);
  const planType = body?.planType as PlanType;
  const code = typeof body?.code === "string" ? body.code.slice(0, 64) : null;
  const inviteCode = String(body?.inviteCode ?? "");
  if (!Object.hasOwn(PLAN_TITLES, planType)) return fail("Unknown pass", 400);

  const args = { p_plan: planType, p_code: code };
  const quoted = await supabase.rpc("quote_pass", args);
  if (quoted.error) return fail("Could not check the price", 500);
  const quote = quoted.data as PassQuote;
  if (quote.code_error) return fail("This code cannot be used", 400);

  const accessToken = process.env.MERCADOPAGO_ACCESS_TOKEN;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  const service = getSupabaseServiceAdminClient();
  const isFree = quote.amount_ars === 0;
  if (!isFree) {
    if (process.env.PAYMENTS_ENABLED !== "true") {
      return fail("Passes cannot be bought yet", 404);
    }
    // A payment needs the webhook secret to be confirmed, and the law asks for
    // the seller's details on the site
    if (
      !accessToken ||
      !appUrl ||
      !service ||
      !isSellerKnown ||
      !process.env.MERCADOPAGO_WEBHOOK_SECRET
    ) {
      console.error("[/api/checkout] Payments are on but not fully set up");
      return fail("Payments are not set up yet", 503);
    }
  }

  const created = await supabase.rpc("create_pass_order", args);
  if (created.error) return fail(created.error.message, 400);
  const order = created.data as PassOrder;
  if (order.status === "paid") return NextResponse.json({ granted: true });

  // The price may have changed since the quote, so check again before charging
  if (!accessToken || !appUrl || !service) {
    return fail("The price changed. Please try again.", 409);
  }

  try {
    const path = /^[A-Za-z0-9]{4,12}$/.test(inviteCode)
      ? `/party/${inviteCode}`
      : "/account";
    const checkout = await createCheckout({
      accessToken,
      orderId: order.id,
      title: `TailoredPlay ${PLAN_TITLES[planType]}`,
      amountArs: Number(order.amount_ars),
      email: auth.user.email,
      returnUrl: new URL(path, appUrl).toString(),
    });
    await service
      .from("pass_orders")
      .update({ provider_order_id: checkout.id })
      .eq("id", order.id);
    return NextResponse.json({ checkoutUrl: checkout.checkoutUrl });
  } catch (err) {
    console.error("[/api/checkout]", err);
    return fail("Mercado Pago is not answering. Please try again.", 502);
  }
}
