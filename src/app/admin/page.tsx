import Link from "next/link";
import { Lock } from "lucide-react";
import { requireAdminUser } from "@/lib/supabase/auth-guards";
import AdminDashboardClient from "./AdminDashboardClient";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const guard = await requireAdminUser();

  if (!guard.ok) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400">
          <Lock className="h-7 w-7" />
        </div>
        <h1 className="mt-4 text-2xl font-bold text-white">
          Admin Access Restricted
        </h1>
        <p className="mt-2 text-xs text-slate-400">{guard.error}</p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-indigo-500"
        >
          Back to Home
        </Link>
      </div>
    );
  }

  return <AdminDashboardClient />;
}
