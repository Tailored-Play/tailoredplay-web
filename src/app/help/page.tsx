import type { Metadata } from "next";
import Link from "next/link";
import { TextPage } from "@/components/legal/TextPage";

export const metadata: Metadata = {
  title: "Help",
  description: "How to host a party, invite people and fix common problems.",
};

export default function HelpPage() {
  return (
    <TextPage
      en={{
        title: "Help",
        sections: [
          {
            title: "How do I invite people?",
            body: (
              <p>
                Host a party and copy its link into your call or chat. People can
                also scan the QR, or type the 6-character code on the home page.
              </p>
            ),
          },
          {
            title: "Does anyone need an account?",
            body: (
              <p>
                No. Everyone gets a name and can change it. Sign in with your email
                only if you want to keep your points and passes on other devices.
              </p>
            ),
          },
          {
            title: "What do I need to play?",
            body: (
              <p>
                A computer with an up to date Chrome, Edge, Firefox or Safari.
                Phones work too, held sideways.
              </p>
            ),
          },
          {
            title: "The game takes long to load",
            body: (
              <p>
                The first time, the browser downloads the game, so it depends on
                your connection. If it stops, reload the page. You go back to the
                same party.
              </p>
            ),
          },
          {
            title: "It says the party is full",
            body: <p>The host can raise the number of players in the lobby.</p>,
          },
          {
            title: "Someone lost their connection",
            body: <p>They can open the same link again. They go back to the party with their points.</p>,
          },
          {
            title: "How do the points work?",
            body: (
              <p>
                After each round the best score gets 100 points, the second 80, the
                third 65 and so on. They add up from game to game until the party
                ends.
              </p>
            ),
          },
          {
            title: "My pass is not there",
            body: (
              <p>
                Check that you are signed in with the email you paid with. Passes
                are in <Link href="/account" className="link">your account</Link>. If
                yours is missing after a few minutes, <Link href="/contact" className="link">write to us</Link>.
              </p>
            ),
          },
        ],
      }}
      es={{
        title: "Ayuda",
        sections: [
          {
            title: "¿Cómo invito a la gente?",
            body: (
              <p>
                Creá una fiesta y copiá el enlace en tu llamada o chat. También
                pueden escanear el QR o escribir el código de 6 caracteres en la
                página de inicio.
              </p>
            ),
          },
          {
            title: "¿Alguien necesita una cuenta?",
            body: (
              <p>
                No. Cada persona recibe un nombre y lo puede cambiar. Entrá con tu
                correo solo si querés conservar tus puntos y pases en otros
                dispositivos.
              </p>
            ),
          },
          {
            title: "¿Qué necesito para jugar?",
            body: (
              <p>
                Una compu con Chrome, Edge, Firefox o Safari al día. También
                funciona el celular, de costado.
              </p>
            ),
          },
          {
            title: "El juego tarda en cargar",
            body: (
              <p>
                La primera vez el navegador descarga el juego, así que depende de
                tu conexión. Si se traba, recargá la página. Volvés a la misma
                fiesta.
              </p>
            ),
          },
          {
            title: "Dice que la fiesta está llena",
            body: <p>Quien organiza puede subir la cantidad de jugadores en la sala.</p>,
          },
          {
            title: "Alguien perdió la conexión",
            body: <p>Puede abrir el mismo enlace otra vez. Vuelve a la fiesta con sus puntos.</p>,
          },
          {
            title: "¿Cómo funcionan los puntos?",
            body: (
              <p>
                Después de cada ronda, el mejor resultado suma 100 puntos, el
                segundo 80, el tercero 65 y así. Se acumulan de un juego al otro
                hasta que termina la fiesta.
              </p>
            ),
          },
          {
            title: "Mi pase no aparece",
            body: (
              <p>
                Fijate si entraste con el correo con el que pagaste. Los pases
                están en <Link href="/account" className="link">tu cuenta</Link>. Si
                después de unos minutos no está, <Link href="/contact" className="link">escribinos</Link>.
              </p>
            ),
          },
        ],
      }}
    />
  );
}
