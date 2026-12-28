import Link from "next/link";

export const metadata = {
  title: "Terms of Service — TailoredPlay",
};

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-extrabold text-white">Terms of Service</h1>
      <p className="mt-2 text-xs text-slate-400">Last updated: December 2026</p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-300">
        <section>
          <h2 className="text-base font-bold text-white">1. Use of the service</h2>
          <p className="mt-1.5">
            TailoredPlay provides browser-based multiplayer party games for
            teams and social groups. Please use respectful display names and
            chat messages, and do not attempt to disrupt games or access
            parties you were not invited to.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-white">2. Availability</h2>
          <p className="mt-1.5">
            The service is provided &ldquo;as is&rdquo; without warranties of
            uninterrupted uptime. We may update or retire games at any time.
          </p>
        </section>
      </div>

      <Link
        href="/"
        className="mt-10 inline-flex items-center text-xs font-semibold text-indigo-400 hover:underline"
      >
        ← Back to TailoredPlay
      </Link>
    </div>
  );
}
