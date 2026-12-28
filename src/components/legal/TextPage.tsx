"use client";

import React from "react";
import { useLang } from "@/lib/i18n";

export interface TextSection {
  title: string;
  body: React.ReactNode;
}
export interface TextContent {
  title: string;
  intro?: React.ReactNode;
  sections: TextSection[];
}

/** A page of plain text, written once in each language. */
export function TextPage({
  en,
  es,
  updated,
}: {
  en: TextContent;
  es: TextContent;
  updated?: { en: string; es: string };
}) {
  const { lang } = useLang();
  const page = lang === "es" ? es : en;
  return (
    <article className="prose-page mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <h1 className="text-4xl sm:text-5xl">{page.title}</h1>
      {updated && (
        <p className="text-sm text-ink-soft">
          {lang === "es" ? `Actualizado en ${updated.es}` : `Updated in ${updated.en}`}
        </p>
      )}
      {page.intro && <div className="text-lg">{page.intro}</div>}
      {page.sections.map(({ title, body }) => (
        <section key={title}>
          <h2>{title}</h2>
          {body}
        </section>
      ))}
    </article>
  );
}
