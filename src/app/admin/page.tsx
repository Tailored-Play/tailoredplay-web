import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminUser } from "@/lib/supabase/auth-guards";
import AdminDashboardClient from "./AdminDashboardClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function AdminPage() {
  const guard = await requireAdminUser();
  if (guard.ok) return <AdminDashboardClient />;

  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <h1 className="text-4xl">This page is for admins</h1>
      <p className="mt-4 text-lg text-ink-soft">
        Sign in with an admin account in{" "}
        <Link href="/account" className="link">your account</Link>, then come back.
      </p>
    </div>
  );
}
