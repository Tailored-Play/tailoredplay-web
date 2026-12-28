import type { Metadata } from "next";
import Link from "next/link";
import { TextPage } from "@/components/legal/TextPage";
import { CONTACT_EMAIL } from "@/lib/site";

export const metadata: Metadata = { title: "Contact" };

const mail = (
  <a
    href={`mailto:${CONTACT_EMAIL}`}
    className="btn btn-play btn-big mt-4 max-w-full break-all"
  >
    {CONTACT_EMAIL}
  </a>
);

export default function ContactPage() {
  return (
    <TextPage
      en={{
        title: "Contact",
        intro: (
          <>
            <p>Questions, problems, ideas for a game, or something for your company. Write to us:</p>
            {mail}
          </>
        ),
        sections: [
          {
            title: "If something broke",
            body: (
              <p>
                Tell us the party code, the game, your browser and what you saw. A
                screenshot helps a lot. The <Link href="/help" className="link">help page</Link>{" "}
                covers the usual problems.
              </p>
            ),
          },
          {
            title: "If it is about a payment",
            body: (
              <p>
                Write from the email you paid with. To return a pass, use{" "}
                <Link href="/arrepentimiento" className="link" lang="es">Botón de arrepentimiento</Link>.
              </p>
            ),
          },
        ],
      }}
      es={{
        title: "Contacto",
        intro: (
          <>
            <p>Preguntas, problemas, ideas para un juego o algo para tu empresa. Escribinos:</p>
            {mail}
          </>
        ),
        sections: [
          {
            title: "Si algo se rompió",
            body: (
              <p>
                Contanos el código de la fiesta, el juego, tu navegador y qué viste.
                Una captura ayuda mucho. En la <Link href="/help" className="link">página de ayuda</Link>{" "}
                están los problemas más comunes.
              </p>
            ),
          },
          {
            title: "Si es por un pago",
            body: (
              <p>
                Escribinos desde el correo con el que pagaste. Para devolver un pase,
                usá el <Link href="/arrepentimiento" className="link">Botón de arrepentimiento</Link>.
              </p>
            ),
          },
        ],
      }}
    />
  );
}
