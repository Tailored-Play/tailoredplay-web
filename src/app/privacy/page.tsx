import Link from "next/link";

export const metadata = {
  title: "Privacy Policy — TailoredPlay",
};

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-extrabold text-white">Privacy Policy</h1>
      <p className="mt-2 text-xs text-slate-400">Last updated: December 2026</p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-300">
        <section>
          <h2 className="text-base font-bold text-white">1. What we collect</h2>
          <p className="mt-1.5">
            When you join a TailoredPlay party as a guest, we create an
            anonymous session identifier and a random display name so your team
            can see you in the lobby and on the podium. Avatars are generated
            locally in your browser and are not sent to third-party avatar
            services.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-white">2. Party data</h2>
          <p className="mt-1.5">
            Party lobbies, chat messages, and round scores are visible only to
            participants who join that party with its invite code.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-white">
            3. Email and purchases
          </h2>
          <p className="mt-1.5">
            Signing in is optional. If you do, we keep your email to recognize
            your account. Other players cannot see it. If you get a pass, we
            keep a record of it. Mercado Pago handles the payment and receives
            your email, and we never see your card details.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-white">4. Contact</h2>
          <p className="mt-1.5">
            For data deletion requests or privacy questions, write to{" "}
            <a
              href="mailto:Tailoredlabs@gmail.com"
              className="font-semibold text-indigo-300 underline"
            >
              Tailoredlabs@gmail.com
            </a>
            .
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
