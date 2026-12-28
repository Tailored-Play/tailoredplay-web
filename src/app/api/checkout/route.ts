import { NextRequest, NextResponse } from "next/server";
import { PlanType } from "@/types/database";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const ALLOWED_PLANS: readonly PlanType[] = [
  "party_pass_24h",
  "pro_monthly",
  "lifetime",
];

export async function POST(req: NextRequest) {
  // Launch Decision D1: Payments are disabled unless explicitly enabled on the server.
  if (process.env.PAYMENTS_ENABLED !== "true") {
    return NextResponse.json(
      { error: "Payments are currently disabled" },
      { status: 404 }
    );
  }

  try {
    const supabase = await getSupabaseServerClient();
    const authResult = supabase ? await supabase.auth.getUser() : null;
    const authenticatedUserId = authResult?.data?.user?.id;

    if (!authenticatedUserId) {
      return NextResponse.json(
        { error: "Authentication required" },
        { status: 401 }
      );
    }

    const body = await req.json();
    const { partyId, planType, provider } = body as {
      partyId?: string;
      planType: PlanType;
      provider: "mercadopago" | "lemonsqueezy";
    };

    if (!planType || !ALLOWED_PLANS.includes(planType) || !provider) {
      return NextResponse.json(
        { error: "Invalid planType or provider" },
        { status: 400 }
      );
    }

    const appUrl = (
      process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
    ).replace(/\/$/, "");

    if (provider === "mercadopago" && process.env.MERCADOPAGO_ACCESS_TOKEN) {
      const mpPrices: Record<PlanType, number> = {
        party_pass_24h: 9900,
        pro_monthly: 29000,
        lifetime: 149000,
      };

      const preferencePayload = {
        items: [
          {
            id: planType,
            title: `TailoredPlay Host Pass (${planType})`,
            quantity: 1,
            currency_id: "ARS",
            unit_price: mpPrices[planType],
          },
        ],
        external_reference: JSON.stringify({
          userId: authenticatedUserId,
          partyId,
          planType,
        }),
        back_urls: {
          success: appUrl,
          failure: appUrl,
        },
        auto_return: "approved",
        notification_url: `${appUrl}/api/webhooks/payment?provider=mercadopago`,
      };

      const mpRes = await fetch(
        "https://api.mercadopago.com/checkout/preferences",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${process.env.MERCADOPAGO_ACCESS_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(preferencePayload),
        }
      );

      if (mpRes.ok) {
        const mpData = await mpRes.json();
        return NextResponse.json({
          checkoutUrl: mpData.init_point,
          reference: mpData.id,
        });
      }

      return NextResponse.json(
        { error: "Mercado Pago checkout creation failed" },
        { status: 502 }
      );
    }

    return NextResponse.json(
      { error: "Selected payment provider is not configured" },
      { status: 503 }
    );
  } catch (err) {
    console.error("[/api/checkout] Error:", err);
    return NextResponse.json(
      { error: "Failed to initialize checkout" },
      { status: 500 }
    );
  }
}
