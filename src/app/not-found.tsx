import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <p className="text-xs font-bold uppercase tracking-widest text-indigo-400">
        404
      </p>
      <h1 className="mt-2 text-3xl font-extrabold text-white">
        Page not found
      </h1>
      <p className="mt-3 text-sm text-slate-400">
        The party room or page you&apos;re looking for doesn&apos;t exist or has
        ended.
      </p>
      <Link
        href="/"
        className="mt-6 inline-flex min-h-[44px] items-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-500"
      >
        Back to Home
      </Link>
    </div>
  );
}
