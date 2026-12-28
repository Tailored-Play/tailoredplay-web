import { getSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/client";

export type AdminGuardResult =
  | { ok: true; userId: string; isLocalDev: boolean }
  | { ok: false; status: 401 | 403; error: string };

const GAME_SLUG_REGEX = /^[a-z0-9-]+$/;
const ALLOWED_BUILD_FILE_REGEX =
  /^[a-zA-Z0-9._-]+(\.loader\.js|\.framework\.js(\.br|\.gz)?|\.wasm(\.br|\.gz)?|\.data(\.br|\.gz)?)$/;

export function isValidGameSlug(slug: string): boolean {
  return (
    typeof slug === "string" &&
    slug.length >= 1 &&
    slug.length <= 64 &&
    GAME_SLUG_REGEX.test(slug)
  );
}

export function isAllowedBuildFileName(fileName: string): boolean {
  if (typeof fileName !== "string" || fileName.length === 0 || fileName.length > 128) {
    return false;
  }
  if (fileName.includes("..") || fileName.includes("/") || fileName.includes("\\")) {
    return false;
  }
  return ALLOWED_BUILD_FILE_REGEX.test(fileName);
}

/** Game pictures. The admin page turns every picture into a WebP with this name. */
export const isAllowedImageName = (fileName: string) =>
  /^image-[0-9-]{1,40}\.webp$/.test(fileName);

/**
 * Server-side admin check for API routes and Server Components.
 * - When Supabase is configured: verifies authenticated session + profiles.role === 'admin'.
 * - When Supabase is not configured:
 *   - In production: always denies (403).
 *   - In local development: allows local CMS testing.
 */
export async function requireAdminUser(): Promise<AdminGuardResult> {
  if (!isSupabaseConfigured()) {
    if (process.env.NODE_ENV === "production") {
      return {
        ok: false,
        status: 403,
        error: "Admin access is disabled when authentication is not configured",
      };
    }
    return { ok: true, userId: "local-dev-admin", isLocalDev: true };
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return { ok: false, status: 401, error: "Authentication client unavailable" };
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false, status: 401, error: "Authentication required" };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile || profile.role !== "admin") {
    return { ok: false, status: 403, error: "Admin privileges required" };
  }

  return { ok: true, userId: user.id, isLocalDev: false };
}
