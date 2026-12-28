import type { Metadata } from "next";
import Link from "next/link";
import { TextPage } from "@/components/legal/TextPage";
import { CONTACT_EMAIL, SELLER } from "@/lib/site";

export const metadata: Metadata = { title: "Terms" };

const mail = (
  <a href={`mailto:${CONTACT_EMAIL}`} className="link">
    {CONTACT_EMAIL}
  </a>
);
const seller = SELLER.name
  ? ` (${SELLER.name}, CUIT ${SELLER.taxId}, ${SELLER.address})`
  : "";

export default function TermsPage() {
  return (
    <TextPage
      updated={{ en: "December 2026", es: "diciembre de 2026" }}
      en={{
        title: "Terms",
        sections: [
          {
            title: "What TailoredPlay is",
            body: (
              <p>
                TailoredPlay is a website by Tailored Labs{seller} where groups
                play multiplayer games together in the browser. Playing is free.
              </p>
            ),
          },
          {
            title: "Playing fair",
            body: (
              <ul>
                <li>Use names and messages that everyone in the party can read comfortably.</li>
                <li>Only enter parties you were invited to.</li>
                <li>Do not try to break the games, the site or other people&apos;s accounts.</li>
              </ul>
            ),
          },
          {
            title: "Passes",
            body: (
              <>
                <p>
                  A pass removes ads from the parties you host. It is one payment
                  in Argentine pesos through Mercado Pago and never renews. A pass
                  waits in your account until you start it, and its time counts
                  from then. If you start another one, the times add up.
                </p>
                <p>
                  An unstarted pass can be returned within 10 days. A started pass
                  cannot. See the{" "}
                  <Link href="/refunds" className="link">refund terms</Link>.
                </p>
              </>
            ),
          },
          {
            title: "Promo codes",
            body: (
              <p>
                Each code works once per account and may have an end date, a limit
                of uses or a specific pass. Codes cannot be exchanged for money.
              </p>
            ),
          },
          {
            title: "Changes and interruptions",
            body: (
              <p>
                We add, change and sometimes retire games. The site can be down for
                a while for repairs. If a problem on our side leaves you without a
                pass you paid for, we fix it or return your money.
              </p>
            ),
          },
          {
            title: "The law that applies",
            body: (
              <p>
                Argentine law applies, and nothing here takes away your rights as a
                consumer. Questions: {mail}.
              </p>
            ),
          },
        ],
      }}
      es={{
        title: "Términos",
        sections: [
          {
            title: "Qué es TailoredPlay",
            body: (
              <p>
                TailoredPlay es un sitio de Tailored Labs{seller} donde los grupos
                juegan juntos en el navegador. Jugar es gratis.
              </p>
            ),
          },
          {
            title: "Jugar bien",
            body: (
              <ul>
                <li>Usá nombres y mensajes que cualquiera en la fiesta pueda leer con comodidad.</li>
                <li>Entrá solo a las fiestas a las que te invitaron.</li>
                <li>No intentes romper los juegos, el sitio ni las cuentas de otras personas.</li>
              </ul>
            ),
          },
          {
            title: "Pases",
            body: (
              <>
                <p>
                  Un pase quita la publicidad de las fiestas que organizás. Es un
                  solo pago en pesos argentinos por Mercado Pago y no se renueva.
                  El pase espera en tu cuenta hasta que lo iniciás, y su tiempo
                  corre desde ese momento. Si iniciás otro, los tiempos se suman.
                </p>
                <p>
                  Un pase sin iniciar se puede devolver dentro de los 10 días. Uno
                  iniciado, no. Mirá las{" "}
                  <Link href="/refunds" className="link">condiciones de reembolso</Link>.
                </p>
              </>
            ),
          },
          {
            title: "Códigos promocionales",
            body: (
              <p>
                Cada código sirve una vez por cuenta y puede tener fecha de
                vencimiento, un límite de usos o un pase específico. No se cambian
                por dinero.
              </p>
            ),
          },
          {
            title: "Cambios e interrupciones",
            body: (
              <p>
                Sumamos, cambiamos y a veces retiramos juegos. El sitio puede dejar
                de funcionar un rato por arreglos. Si un problema nuestro te deja
                sin un pase que pagaste, lo arreglamos o te devolvemos el dinero.
              </p>
            ),
          },
          {
            title: "La ley que se aplica",
            body: (
              <p>
                Se aplica la ley argentina, y nada de lo que dice acá te quita
                derechos como consumidor. Consultas: {mail}.
              </p>
            ),
          },
        ],
      }}
    />
  );
}
