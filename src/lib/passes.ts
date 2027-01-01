import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Translate } from "@/lib/i18n";
import {
  AdminOrder,
  CancellationRequest,
  GameAccess,
  PassOrder,
  PassQuote,
  Person,
  PlanType,
  MonetizationSettings,
  PassColumn,
  Profile,
  PromoCode,
} from "@/types/database";

export const PLAN_TITLES: Record<PlanType, string> = {
  party_pass_24h: "24-Hour Party Pass",
  pro_monthly: "30-Day Host Pass",
  lifetime: "Lifetime Host Pass",
};

export const planTitle = (plan: PlanType, t: Translate) =>
  ({
    party_pass_24h: t("24-Hour Party Pass", "Pase de Fiesta de 24 horas"),
    pro_monthly: t("30-Day Host Pass", "Pase de Anfitrión de 30 días"),
    lifetime: t("Lifetime Host Pass", "Pase de Anfitrión de por vida"),
  })[plan];

export const codeErrorText = (
  error: NonNullable<PassQuote["code_error"]>,
  t: Translate
) =>
  ({
    not_found: t(
      "We don't know this code. Check the spelling.",
      "No conocemos este código. Revisá cómo está escrito."
    ),
    expired: t("This code has expired.", "Este código venció."),
    other_pass: t(
      "This code is for a different pass.",
      "Este código es para otro pase."
    ),
    already_used: t("You already used this code.", "Ya usaste este código."),
    used_up: t("This code has been used up.", "Este código ya se agotó."),
  })[error];

/** How much less a price is, in whole percents and never more than it really is. */
export const percentOff = (list: number, price: number) =>
  Math.floor(((list - price) * 100) / list);

/** Today in Argentina, like 2026-12-28. Sales start and end by this day. */
export const todayInArgentina = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });

/** The sale of a pass, or null when none runs today. */
export function currentSale(settings: MonetizationSettings, pass: PassColumn) {
  const price = settings[`${pass}_sale_price_ars`];
  const startsOn = settings[`${pass}_sale_starts_on`];
  const endsOn = settings[`${pass}_sale_ends_on`];
  const today = todayInArgentina();
  if (!price || !startsOn || !endsOn || today < startsOn || today > endsOn) return null;
  return { price, startsOn, endsOn, showsPercent: settings[`${pass}_sale_shows_percent`] ?? true };
}

export const hasActivePass = (profile: Profile | null) =>
  Boolean(
    profile?.ad_free_until && new Date(profile.ad_free_until) > new Date()
  );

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

/** Finished purchases, newest first. Free codes count as purchases too. */
export async function listMyOrders(userId: string): Promise<PassOrder[]> {
  const orders = await run<PassOrder[]>(
    client()
      .from("pass_orders")
      .select("*")
      .eq("user_id", userId)
      .neq("status", "pending")
  );
  return orders.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export const startPass = (orderId: string) =>
  run<PassOrder>(client().rpc("start_pass", { p_order: orderId }));

/** Returns the code of the refund request. */
export const withdrawPass = (orderId: string) =>
  run<string>(client().rpc("withdraw_pass", { p_order: orderId }));

/** Returns the code of the request. Works without an account. */
export const submitCancellation = (
  kind: CancellationRequest["kind"],
  email: string,
  message: string
) =>
  run<string>(
    client().rpc("submit_cancellation", {
      p_kind: kind,
      p_email: email,
      p_message: message,
    })
  );

const RETURN_DAYS = 14;

/** Only a paid pass that nobody started can go back. The database checks it again. */
export const canReturn = (order: PassOrder) =>
  order.status === "paid" &&
  !order.started_at &&
  Number(order.amount_ars) > 0 &&
  Date.now() - new Date(order.paid_at ?? order.created_at).getTime() <
    RETURN_DAYS * 24 * 60 * 60 * 1000;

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

/** Every game given to someone. Null in a database without migration 011. */
export async function listGameAccess(): Promise<GameAccess[] | null> {
  const { data, error } = await client()
    .from("game_access")
    .select("game_id, user_id, profile:profiles!game_access_user_id_fkey(username)")
    .order("created_at");
  if (error) {
    if (error.code === "PGRST205" || error.code === "42P01") return null;
    throw new Error(error.message);
  }
  type Row = { game_id: string; user_id: string; profile: { username: string } | null };
  return (data as unknown as Row[]).map(({ profile, ...row }) => ({ ...row, username: profile?.username ?? "" }));
}

export const giveGame = (userId: string, gameId: string) =>
  run<void>(client().from("game_access").insert({ user_id: userId, game_id: gameId }));

export const takeGameBack = (userId: string, gameId: string) =>
  run<void>(client().from("game_access").delete().eq("user_id", userId).eq("game_id", gameId));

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
    "code" | "percent_off" | "plan_type" | "max_uses" | "expires_at" | "note" | "stacks_with_sale"
  >
) => run<void>(client().from("promo_codes").insert(code));

export const setPromoCodeActive = (id: string, isActive: boolean) =>
  run<void>(
    client().from("promo_codes").update({ is_active: isActive }).eq("id", id)
  );

export const setPromoCodeStacks = (id: string, stacks: boolean) =>
  run<void>(
    client().from("promo_codes").update({ stacks_with_sale: stacks }).eq("id", id)
  );

export const listAllOrders = () =>
  run<AdminOrder[]>(client().rpc("admin_list_orders"));

export async function listCancellations(): Promise<CancellationRequest[]> {
  const requests = await run<CancellationRequest[]>(
    client().from("cancellation_requests").select("*")
  );
  return requests.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export const answerCancellation = (
  id: string,
  status: "done" | "refused",
  answer: string
) =>
  run<void>(
    client().rpc("admin_answer_request", {
      p_id: id,
      p_status: status,
      p_answer: answer,
    })
  );

/** A random code without letters and digits that look alike. */
export function randomCode(): string {
  const letters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return Array.from(crypto.getRandomValues(new Uint32Array(10)), (n) =>
    letters.charAt(n % letters.length)
  ).join("");
}
