"use client";

import { useEffect, useState } from "react";
import { isGoogleSignInOn, startGoogleSignIn } from "@/lib/google-sign-in";
import { useLang } from "@/lib/i18n";
import { useAuth } from "@/providers/AuthProvider";

/** Shows only while Google is turned on in Supabase. */
export function GoogleButton() {
  const { t } = useLang();
  // Without a guest session yet, there is nothing to connect to Google
  const { profile } = useAuth();
  const [isOn, setIsOn] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void isGoogleSignInOn().then((on) => {
      if (!cancelled) setIsOn(on);
    });
    // The browser's Back button can bring this page back exactly as it was left
    const handleReturn = () => setIsBusy(false);
    window.addEventListener("pageshow", handleReturn);
    return () => {
      cancelled = true;
      window.removeEventListener("pageshow", handleReturn);
    };
  }, []);

  if (!isOn) return null;

  const handleClick = async () => {
    setIsBusy(true);
    setHasError(false);
    const { error } = await startGoogleSignIn();
    if (!error) return;
    console.error("[google sign-in]", error);
    setHasError(true);
    setIsBusy(false);
  };

  return (
    <div className="mt-4">
      <button type="button" disabled={isBusy || !profile} onClick={handleClick} className="btn w-full ring-2 ring-inset ring-line">
        <svg viewBox="0 0 48 48" aria-hidden="true" className="h-5 w-5">
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
        </svg>
        {isBusy ? t("One moment...", "Un momento...") : t("Continue with Google", "Continuar con Google")}
      </button>
      {hasError && (
        <p role="alert" className="error-text mt-2">
          {t(
            "We could not open Google. Try again, or use your email.",
            "No pudimos abrir Google. Probá de nuevo o usá tu correo."
          )}
        </p>
      )}
      <p className="mt-4 text-center text-ink-soft">{t("or with your email", "o con tu correo")}</p>
    </div>
  );
}
