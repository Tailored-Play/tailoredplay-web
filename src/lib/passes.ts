import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  PassQuote,
  Person,
  PlanType,
  PromoCode,
} from "@/types/database";

export const PLAN_TITLES: Record<PlanType, string> = {
  party_pass_24h: "24-Hour Party Pass",
  pro_monthly: "30-Day Host Pass",
  lifetime: "Lifetime Host Pass",
};

export const CODE_ERRORS: Record<
  NonNullable<PassQuote["code_error"]>,
  string
> = {
  not_found: "We don't know this code. Check the spelling.",
  expired: "This code has expired.",
  other_pass: "This code is for a different pass.",
  already_used: "You already used this code.",
  used_up: "This code has been used up.",
};

function client() {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) throw new Error("This needs the online database (Supabase).");
  return supabase;
}

async function run<T>(
  query: PromiseLike<{ data: unknown; error: { message: string } | null }>
): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data as T;
}

export const quotePass = (plan: PlanType, code: string) =>
  run<PassQuote>(
    client().rpc("quote_pass", { p_plan: plan, p_code: code || null })
  );

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

export const findPeople = (query: string) =>
  run<Person[]>(client().rpc("admin_find_people", { p_query: query }));

export const grantPass = (userId: string, plan: PlanType) =>
  run<void>(client().rpc("admin_grant_pass", { p_user: userId, p_plan: plan }));

export const revokePasses = (userId: string) =>
  run<void>(client().rpc("admin_revoke_passes", { p_user: userId }));

export const setDiscount = (userId: string, percentOff: number) =>
  percentOff > 0
    ? run<void>(
        client()
          .from("user_discounts")
          .upsert({ user_id: userId, percent_off: percentOff })
      )
    : run<void>(client().from("user_discounts").delete().eq("user_id", userId));

/** Codes with the number of finished uses. */
export async function listPromoCodes(): Promise<PromoCode[]> {
  const rows = await run<
    Array<PromoCode & { pass_orders: Array<{ count: number }> }>
  >(
    client()
      .from("promo_codes")
      .select("*, pass_orders(count)")
      .neq("pass_orders.status", "pending")
      .order("created_at", { ascending: false })
  );
  return rows.map((row) => ({ ...row, uses: row.pass_orders[0]?.count ?? 0 }));
}

export const createPromoCode = (
  code: Pick<
    PromoCode,
    "code" | "percent_off" | "plan_type" | "max_uses" | "expires_at" | "note"
  >
) => run<void>(client().from("promo_codes").insert(code));

export const setPromoCodeActive = (id: string, isActive: boolean) =>
  run<void>(
    client().from("promo_codes").update({ is_active: isActive }).eq("id", id)
  );

/** A random code without letters and digits that look alike. */
export function randomCode(): string {
  const letters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return Array.from(crypto.getRandomValues(new Uint32Array(10)), (n) =>
    letters.charAt(n % letters.length)
  ).join("");
}
