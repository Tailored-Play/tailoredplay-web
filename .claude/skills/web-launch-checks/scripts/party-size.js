// The host's party size: which games it hides, odd numbers, and what is remembered.
// Local build with NEXT_PUBLIC_SAMPLE_GAMES=true. Env: BASE, THEME.
const { chromium } = require("playwright-core");
const axe = require("fs").readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const BASE = process.env.BASE ?? "http://localhost:3001";
let failures = 0;
const check = (name, ok, extra = "") => {
  if (!ok) failures++;
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : extra);
};

(async () => {
  const browser = await chromium.launch({ channel: process.env.CHANNEL ?? "chrome", headless: true });
  const run = async (size, viewport, locale) => {
    const t = (en, es) => (locale === "es-AR" ? es : en);
    const context = await browser.newContext({ viewport, locale, colorScheme: process.env.THEME ?? "light" });
    const page = await context.newPage();
    page.on("pageerror", (e) => check(`${size}: no page error`, false, e.message));
    await page.goto(BASE);
    await page.getByRole("button", { name: t("Host a party", "Crear una fiesta") }).click();
    await page.waitForURL("**/party/*");
    const slider = page.getByRole("slider", { name: t("Party size", "Tamaño de la fiesta") });
    await slider.waitFor();
    const others = () => page.locator("section[aria-labelledby=others-title] li h3").allInnerTexts();
    const notice = page.getByText(t(/games? do(es)? not work for/, /juegos? no sirven? para/));
    const setSize = async (n) => {
      const now = Number(await slider.inputValue());
      await slider.focus();
      for (let i = 0; i < Math.abs(n - now); i++) await page.keyboard.press(n > now ? "ArrowRight" : "ArrowLeft");
      await page.waitForTimeout(900);
    };

    const all = await others();
    check(`${size}: a new party shows every game`, (await slider.inputValue()) === "8" && (await notice.count()) === 0 && all.includes("Cable Car Chaos"));

    await setSize(3);
    const three = await others();
    check(`${size}: 3 players hide the games for even numbers and for 4 or more`, !three.includes("Cable Car Chaos") && !three.includes("Signal Lost") && three.includes("Mango Rush"), three.join());
    check(`${size}: the site says how many are hidden`, (await notice.innerText()).startsWith(String(all.length - three.length)), await notice.innerText());
    check(`${size}: the party has room for 3`, (await page.locator("#players-title").innerText()).includes("/3"));
    await page.evaluate(axe);
    const found = await page.evaluate(() => axe.run().then((r) => r.violations.map((v) => `${v.id} ${v.nodes[0].html.slice(0, 90)}`)));
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(`${size}: accessible and fits`, found.length === 0 && wide <= 0, [...found, wide].join(" | "));
    await page.screenshot({ path: `size-${size}.png`, fullPage: true });

    await page.reload();
    await notice.waitFor();
    check(`${size}: a reload keeps the choice`, (await slider.inputValue()) === "3" && (await others()).length === three.length);
    for (let i = 0; i < 6; i++) {
      await page.getByRole("button", { name: t("Random game", "Juego al azar") }).click();
      await page.waitForTimeout(250);
      const name = await page.locator("#chosen-title").innerText();
      if (["Cable Car Chaos", "Signal Lost"].includes(name)) check(`${size}: luck respects the size`, false, name);
    }

    await page.getByRole("button", { name: t("Show them anyway", "Mostrarlos igual") }).click();
    check(`${size}: the hidden games can be shown`, (await others()).length === all.length);
    await page.getByRole("button", { name: /(Choose|Elegir).*Cable Car Chaos/ }).click();
    await page.getByText(t("does not work for 3 players", "no sirve para 3 jugadores")).waitFor();
    check(`${size}: choosing one anyway explains the problem`, true);

    // Five people are really here, and the game needs an even number
    const guests = [];
    await setSize(6);
    for (let i = 0; i < 4; i++) {
      const guest = await context.newPage();
      await guest.goto(page.url());
      await guest.locator("#players-title").waitFor();
      guests.push(guest);
    }
    await page.getByText(t("You are 5, and this game needs an even number", "Son 5, y este juego necesita un número par")).waitFor({ timeout: 15000 });
    const start = page.getByRole("button", { name: t("Start for everyone", "Iniciar para todos") });
    check(`${size}: an even game does not start with 5`, await start.isDisabled());
    check(`${size}: guests get no slider`, (await guests[0].getByRole("slider").count()) === 0);
    await setSize(2);
    check(`${size}: the size never drops below the people who are here`, (await slider.inputValue()) === "5", await slider.inputValue());
    await setSize(6);
    const last = await context.newPage();
    await last.goto(page.url());
    await page.waitForFunction(() => document.querySelector("#players-title")?.textContent.includes("(6/6)"), null, { timeout: 15000 });
    check(`${size}: with 6 it can start`, await start.isEnabled());
    await context.close();
  };
  await Promise.all([
    run("computer", { width: 1366, height: 768 }, "en-US"),
    run("phone", { width: 740, height: 360 }, "es-AR"),
  ]);
  await browser.close();
  console.log(failures ? `${failures} FAILED` : "all passed");
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error("FAIL", e.message);
  process.exit(1);
});
