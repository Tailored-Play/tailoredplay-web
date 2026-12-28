import type { Metadata } from "next";
import { TextPage } from "@/components/legal/TextPage";
import { CONTACT_EMAIL } from "@/lib/site";

export const metadata: Metadata = { title: "Privacy" };

const mail = (
  <a href={`mailto:${CONTACT_EMAIL}`} className="link">
    {CONTACT_EMAIL}
  </a>
);

export default function PrivacyPage() {
  return (
    <TextPage
      updated={{ en: "December 2026", es: "diciembre de 2026" }}
      en={{
        title: "Privacy",
        sections: [
          {
            title: "When you play as a guest",
            body: (
              <p>
                We create an anonymous session and a random name you can change.
                Your picture is drawn in your browser from that name.
              </p>
            ),
          },
          {
            title: "In a party",
            body: (
              <p>
                Names, chat messages and points are visible to the people who enter
                that party with its code, and to our administrators when they need
                to solve a problem.
              </p>
            ),
          },
          {
            title: "When you sign in or get a pass",
            body: (
              <>
                <p>
                  Signing in is optional. We keep your email to recognise your
                  account, and other players cannot see it. We keep a record of your
                  passes. Mercado Pago handles payments and receives your email. We
                  never see your card.
                </p>
                <p>
                  If you sign in with Google, Google also gives us your name and
                  picture. Our sign-in system stores them, but we do not use them
                  or show them to anyone.
                </p>
              </>
            ),
          },
          {
            title: "Keeping bots away",
            body: (
              <p>
                When you enter for the first time or ask for a sign-in code, Cloudflare
                Turnstile checks that you are a person. It looks at your browser and your
                connection. Read{" "}
                <a className="link" href="https://www.cloudflare.com/turnstile-privacy-policy/" rel="noreferrer" target="_blank">
                  what Cloudflare does with that
                </a>
                .
              </p>
            ),
          },
          {
            title: "When you ask to cancel something",
            body: <p>We keep the email and the message you send, to answer you and as proof of the request.</p>,
          },
          {
            title: "What stays in your browser",
            body: (
              <p>
                Your session, your language and the light or dark look. If we show ads, Google may use
                cookies for them, and this page will say so before that happens.
              </p>
            ),
          },
          {
            title: "Your data is yours",
            body: (
              <p>
                To see, correct or delete it, write to {mail}. Deleting your
                account also deletes your points and messages.
              </p>
            ),
          },
        ],
      }}
      es={{
        title: "Privacidad",
        sections: [
          {
            title: "Cuando jugás como invitado",
            body: (
              <p>
                Creamos una sesión anónima y un nombre al azar que podés cambiar.
                Tu imagen se dibuja en tu navegador a partir de ese nombre.
              </p>
            ),
          },
          {
            title: "En una fiesta",
            body: (
              <p>
                Los nombres, los mensajes del chat y los puntos los ven las
                personas que entran a esa fiesta con su código, y nuestros
                administradores cuando hace falta resolver un problema.
              </p>
            ),
          },
          {
            title: "Cuando entrás a tu cuenta o tenés un pase",
            body: (
              <>
                <p>
                  Entrar a una cuenta es opcional. Guardamos tu correo para
                  reconocerla, y los demás jugadores no lo ven. Guardamos un registro de
                  tus pases. Mercado Pago se ocupa de los pagos y recibe tu correo.
                  Nunca vemos tu tarjeta.
                </p>
                <p>
                  Si entrás con Google, Google también nos da tu nombre y tu foto.
                  Nuestro sistema de cuentas los guarda, pero no los usamos ni se
                  los mostramos a nadie.
                </p>
              </>
            ),
          },
          {
            title: "Sin bots",
            body: (
              <p>
                Cuando entrás por primera vez o pedís un código, Cloudflare Turnstile
                comprueba que sos una persona. Para eso mira tu navegador y tu conexión.
                Leé{" "}
                <a className="link" href="https://www.cloudflare.com/turnstile-privacy-policy/" rel="noreferrer" target="_blank">
                  qué hace Cloudflare con eso
                </a>
                .
              </p>
            ),
          },
          {
            title: "Cuando pedís cancelar algo",
            body: <p>Guardamos el correo y el mensaje que envíes, para responderte y como constancia del pedido.</p>,
          },
          {
            title: "Lo que queda en tu navegador",
            body: (
              <p>
                Tu sesión, tu idioma y el modo claro u oscuro. Si mostramos publicidad, Google puede usar
                cookies para eso, y esta página lo va a decir antes de que pase.
              </p>
            ),
          },
          {
            title: "Tus datos son tuyos",
            body: (
              <p>
                Para verlos, corregirlos o borrarlos, escribinos a {mail}. Si
                borramos tu cuenta, también se borran tus puntos y mensajes.
              </p>
            ),
          },
        ],
      }}
    />
  );
}
