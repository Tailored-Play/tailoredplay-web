import type { Metadata } from "next";
import Link from "next/link";
import { TextPage } from "@/components/legal/TextPage";
import { CONTACT_EMAIL } from "@/lib/site";

export const metadata: Metadata = { title: "Refunds" };

const mail = (
  <a href={`mailto:${CONTACT_EMAIL}`} className="link">
    {CONTACT_EMAIL}
  </a>
);
const buttonEn = (
  <Link href="/arrepentimiento" className="link">
    Cancel a purchase
  </Link>
);
const buttonEs = (
  <Link href="/arrepentimiento" className="link">
    Botón de arrepentimiento
  </Link>
);

export default function RefundsPage() {
  return (
    <TextPage
      updated={{ en: "December 2026", es: "diciembre de 2026" }}
      en={{
        title: "Refunds",
        intro: (
          <p>
            A pass you have not started can go back within 10 days, for all your
            money. A pass you have started counts as used and cannot be refunded.
          </p>
        ),
        sections: [
          {
            title: "Before you start the pass",
            body: (
              <p>
                After you pay, the pass waits in your account. You have 10 days
                from the purchase to cancel, without giving a reason and at no
                cost. If the last day is not a business day, you have until the
                next one. We return the full amount to the way you paid.
              </p>
            ),
          },
          {
            title: "After you start the pass",
            body: (
              <p>
                When you press Start pass, we ask you to confirm. From then on the
                service is in use, and the right to cancel no longer applies
                (article 3 b of Disposición 954/2025).
              </p>
            ),
          },
          {
            title: "If something is wrong",
            body: (
              <p>
                If we charged you twice, or a pass did not work because of a
                problem on our side, write to {mail}. We fix it or return your
                money, even if the pass was started.
              </p>
            ),
          },
          {
            title: "How to ask",
            body: (
              <p>
                Use Return it for a refund in your account, or {buttonEn} at
                the bottom of every page. You get a request code at once and our
                answer within 24 hours.
              </p>
            ),
          },
          {
            title: "Free passes",
            body: <p>A pass you got for free has no refund, because nothing was paid.</p>,
          },
        ],
      }}
      es={{
        title: "Reembolsos",
        intro: (
          <p>
            Un pase que no iniciaste se puede devolver dentro de los 10 días, por
            el total de tu dinero. Un pase iniciado cuenta como usado y no se
            reembolsa.
          </p>
        ),
        sections: [
          {
            title: "Antes de iniciar el pase",
            body: (
              <p>
                Después de pagar, el pase espera en tu cuenta. Tenés 10 días
                corridos desde la compra para cancelarla, sin dar motivos y sin
                costo. Si el último día no es hábil, tenés hasta el siguiente. Te
                devolvemos el total por el mismo medio de pago.
              </p>
            ),
          },
          {
            title: "Después de iniciar el pase",
            body: (
              <p>
                Cuando tocás Iniciar pase, te pedimos que confirmes. Desde ese
                momento el servicio está en uso y ya no corresponde el
                arrepentimiento (artículo 3 inciso b de la Disposición 954/2025).
              </p>
            ),
          },
          {
            title: "Si algo salió mal",
            body: (
              <p>
                Si te cobramos dos veces, o un pase no funcionó por un problema
                nuestro, escribinos a {mail}. Lo arreglamos o te devolvemos el
                dinero, aunque el pase esté iniciado.
              </p>
            ),
          },
          {
            title: "Cómo pedirlo",
            body: (
              <p>
                Usá Devolverlo y recibir el dinero en tu cuenta, o el {buttonEs} al
                pie de cada página. Recibís un código de solicitud en el momento y
                nuestra respuesta dentro de las 24 horas.
              </p>
            ),
          },
          {
            title: "Pases gratis",
            body: <p>Un pase que recibiste gratis no tiene reembolso, porque no se pagó nada.</p>,
          },
        ],
      }}
    />
  );
}
