"use client";

import { Credit, CREDITS, SHARED_CREDITS } from "@/lib/credits";
import { useLang } from "@/lib/i18n";

function CreditList({ credits }: { credits: Credit[] }) {
  const { lang, t } = useLang();
  const away = { target: "_blank", rel: "noopener noreferrer", className: "link" };
  return (
    <ul className="mt-4 divide-y divide-line rounded-3xl bg-surface px-5">
      {credits.map(({ title, author, license, licenseUrl, url, note, text, files }) => (
        <li key={title} className="py-4">
          <p className="text-lg font-semibold">{url ? <a href={url} {...away}>{title}</a> : title}</p>
          <p>{t(`By ${author}`, `De ${author}`)}</p>
          {license && (
            <p className="text-ink-soft">{licenseUrl ? <a href={licenseUrl} {...away}>{license}</a> : license}</p>
          )}
          {note && <p className="text-ink-soft">{note[lang]}</p>}
          {files && (
            <details className="mt-2">
              <summary className="cursor-pointer font-semibold">{t("Every file", "Todos los archivos")}</summary>
              <ul className="mt-2 columns-2 gap-6 sm:columns-3">
                {files.map((file) => (
                  <li key={file.url} className="break-inside-avoid py-1 first-letter:uppercase">
                    <a href={file.url} {...away}>{file.name}</a>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {text && (
            <details className="mt-2">
              <summary className="cursor-pointer font-semibold">
                {t("Full licence", "Licencia completa (en inglés)")}
              </summary>
              <p lang="en" className="mt-2 whitespace-pre-line break-words text-[0.9375rem] text-ink-soft">{text}</p>
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}

export function CreditsPage({ games }: { games: Array<{ slug: string; title: string }> }) {
  const { t } = useLang();
  const listed = games.filter(({ slug }) => CREDITS[slug]);
  return (
    <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="text-4xl sm:text-5xl">{t("Credits", "Créditos")}</h1>
      <p className="mt-4 text-lg text-ink-soft">
        {t(
          "Our games also use work by these artists and authors. Thank you!",
          "Nuestros juegos también usan el trabajo de estos artistas y autores. ¡Gracias!"
        )}
      </p>
      {listed.map(({ slug, title }) => (
        <section key={slug} id={slug} aria-labelledby={`${slug}-title`} className="mt-10 scroll-mt-24">
          <h2 id={`${slug}-title`} className="text-3xl">{title}</h2>
          <CreditList credits={CREDITS[slug]} />
        </section>
      ))}
      <section aria-labelledby="shared-title" className="mt-10">
        <h2 id="shared-title" className="text-3xl">{t("In every game", "En todos los juegos")}</h2>
        <CreditList credits={SHARED_CREDITS} />
        <p className="mt-4 text-ink-soft">{t("Made with Unity.", "Hechos con Unity.")}</p>
      </section>
    </article>
  );
}
