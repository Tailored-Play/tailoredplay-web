import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getSupabaseServiceAdminClient } from "@/lib/supabase/server";
import { PlanType } from "@/types/database";

const ALLOWED_PLANS: readonly PlanType[] = [
  "party_pass_24h",
  "pro_monthly",
  "lifetime",
];

function computeGrantedUntil(planType: PlanType): string {
  const now = Date.now();
  if (planType === "pro_monthly") {
    return new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString();
  }
  if (planType === "lifetime") {
    return new Date(now + 100 * 365 * 24 * 60 * 60 * 1000).toISOString();
  }
  return new Date(now + 24 * 60 * 60 * 1000).toISOString();
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Dual-Webhook endpoint (Lemon Squeezy & Mercado Pago).
 * Disabled (404) unless PAYMENTS_ENABLED === 'true'.
 */
export async function POST(req: NextRequest) {
  if (process.env.PAYMENTS_ENABLED !== "true") {
    return NextResponse.json(
      { error: "Payment webhooks are currently disabled" },
      { status: 404 }
    );
  }

  try {
    const rawBody = await req.text();
    const signatureHeader = req.headers.get("x-signature") || "";
    const urlProvider = req.nextUrl.searchParams.get("provider");

    if (urlProvider !== "lemonsqueezy" && urlProvider !== "mercadopago") {
      return NextResponse.json(
        { error: "Explicit provider query parameter is required" },
        { status: 400 }
      );
    }

    if (urlProvider === "lemonsqueezy") {
      const secret = process.env.LEMONSQUEEZY_WEBHOOK_SECRET;
      if (!secret || !signatureHeader) {
        return NextResponse.json(
          { error: "Missing Lemon Squeezy webhook secret or signature" },
          { status: 401 }
        );
      }
      const hmac = crypto
        .createHmac("sha256", secret)
        .update(rawBody)
        .digest("hex");
      if (!timingSafeHexEqual(hmac, signatureHeader)) {
        return NextResponse.json(
          { error: "Invalid Lemon Squeezy signature" },
          { status: 401 }
        );
      }
    } else {
      // Mercado Pago requires x-signature verification + fetching payment from API before granting.
      const mpSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
      if (!mpSecret || !signatureHeader) {
        return NextResponse.json(
          { error: "Missing Mercado Pago webhook secret or signature" },
          { status: 401 }
        );
      }
      return NextResponse.json(
        { error: "Mercado Pago webhook verification not yet enabled" },
        { status: 501 }
      );
    }

    const payload = JSON.parse(rawBody || "{}");
    const customData = payload?.meta?.custom_data || {};
    const userId = customData.user_id || customData.userId;
    const planType = (customData.plan_type || customData.planType) as PlanType;
    const externalRef = String(payload?.data?.id || "");

    if (!userId || !ALLOWED_PLANS.includes(planType) || !externalRef) {
      return NextResponse.json(
        { error: "Invalid webhook payload metadata" },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseServiceAdminClient();
    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: "Database service role is not configured" },
        { status: 503 }
      );
    }

    const grantedUntil = computeGrantedUntil(planType);

    const { error: logError } = await supabaseAdmin
      .from("entitlement_logs")
      .insert({
        user_id: userId,
        provider: urlProvider,
        plan_type: planType,
        external_reference: externalRef,
        granted_until: grantedUntil,
      });

    if (logError) {
      return NextResponse.json({ error: logError.message }, { status: 500 });
    }

    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .update({ ad_free_until: grantedUntil, active_plan_type: planType })
      .eq("id", userId);

    if (profileError) {
      return NextResponse.json({ error: profileError.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      provider: urlProvider,
      userId,
      planType,
      grantedUntil,
    });
  } catch (err) {
    console.error("[/api/webhooks/payment] Error:", err);
    return NextResponse.json(
      { error: "Webhook processing error" },
      { status: 500 }
    );
  }
}
