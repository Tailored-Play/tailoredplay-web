"use client";

import Link from "next/link";

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <p className="text-xs font-bold uppercase tracking-widest text-rose-400">
        Something went wrong
      </p>
      <h1 className="mt-2 text-3xl font-extrabold text-white">
        We hit an unexpected snag
      </h1>
      <p className="mt-3 text-sm text-slate-400">
        Please try again. If you were in a party, your room and scores are safe.
      </p>
      <div className="mt-6 flex justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="inline-flex min-h-[44px] items-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-500"
        >
          Try Again
        </button>
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-700 bg-slate-800 px-5 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-700"
        >
          Home
        </Link>
      </div>
    </div>
  );
}
