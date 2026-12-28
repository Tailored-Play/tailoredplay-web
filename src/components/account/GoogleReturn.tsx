"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { finishGoogleSignIn } from "@/lib/google-sign-in";
import { useLang } from "@/lib/i18n";
import { useAuth } from "@/providers/AuthProvider";

/** Where Google sends people back. It finishes the sign-in and returns them to their page. */
export function GoogleReturn() {
  const { refreshState } = useAuth();
  const { t } = useLang();
  const router = useRouter();
  const [hasFailed, setHasFailed] = useState(false);
  const hasStarted = useRef(false);

  useEffect(() => {
    if (hasStarted.current) return;
    hasStarted.current = true;
    void (async () => {
      const result = await finishGoogleSignIn();
      if (result.kind === "leaving") return;
      if (result.kind === "failed") {
        console.error("[google sign-in]", result.error);
        setHasFailed(true);
        return;
      }
      if (result.kind === "signed_in") await refreshState();
      router.replace(result.back);
    })();
  }, [refreshState, router]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
      {hasFailed ? (
        <div className="card max-w-md">
          <h1 className="text-2xl">{t("Google sign-in did not work", "No pudimos entrar con Google")}</h1>
          <p role="alert" className="mt-2">
            {t(
              "Nothing was changed. Try again, or sign in with a code sent to your email.",
              "No cambió nada. Probá de nuevo o entrá con un código enviado a tu correo."
            )}
          </p>
          <Link href="/account" className="btn btn-play mt-4">
            {t("Back to sign in", "Volver a entrar")}
          </Link>
        </div>
      ) : (
        <h1 role="status" className="text-2xl">{t("Signing you in...", "Entrando a tu cuenta...")}</h1>
      )}
    </div>
  );
}
