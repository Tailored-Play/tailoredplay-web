// The home page's highlighted game and the dark theme. Local build with
// NEXT_PUBLIC_SAMPLE_GAMES=true. Env: BASE. Takes about a minute: it waits for real turns.
const { chromium } = require("playwright-core");
const BASE = process.env.BASE ?? "http://localhost:3001";
let failures = 0;
const check = (name, ok, extra = "") => {
  if (!ok) failures++;
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : extra);
};
const TURN = 5000;
const CHOSEN = 15000;

(async () => {
  const browser = await chromium.launch({ channel: process.env.CHANNEL ?? "chrome", headless: true });
  const open = async (options = {}) => {
    const page = await (await browser.newContext({ locale: "en-US", viewport: { width: 1280, height: 1100 }, ...options })).newPage();
    page.on("pageerror", (e) => check("no page error", false, e.message));
    page.on("console", (m) => m.type() === "error" && /hydrat/i.test(m.text()) && check("no hydration error", false, m.text().slice(0, 200)));
    await page.goto(BASE);
    await page.getByRole("button", { name: "Next game" }).waitFor();
    return page;
  };
  const tabOf = (page) => page.locator("[role=tab][aria-selected=true]").innerText();
  const gameOf = (page) => page.locator("section").first().locator("a[href^='/games/']").getAttribute("href");
  const placeOf = async (page) => `${await tabOf(page)} ${await gameOf(page)}`;
  /** Milliseconds until the highlight changes. */
  const change = async (page, limit) => {
    const start = Date.now();
    const before = await placeOf(page);
    while (Date.now() - start < limit) {
      if ((await placeOf(page)) !== before) return Date.now() - start;
      await page.waitForTimeout(100);
    }
    return null;
  };

  await Promise.all([
    (async () => {
      const page = await open();
      const tabs = new Set();
      const start = Date.now();
      const count = await page.getByRole("tab").count();
      while (tabs.size < count && Date.now() - start < TURN * count * 3 + 5000) {
        tabs.add(await tabOf(page));
        await page.waitForTimeout(300);
      }
      check(`it goes through all ${count} tabs by itself`, tabs.size === count, [...tabs].join());
    })(),
    (async () => {
      const page = await open();
      await change(page, TURN * 2);
      const turn = await change(page, TURN * 2);
      check("a game stays about five seconds", turn > TURN - 700 && turn < TURN + 1000, turn);
      await page.getByRole("tab", { name: "New", exact: true }).click();
      check("a click opens the tab", (await tabOf(page)) === "New");
      const chosen = await gameOf(page);
      const held = await change(page, CHOSEN + 4000);
      check("a chosen tab stays longer", held > CHOSEN - 1000 && held < CHOSEN + 2000, held);
      check("it goes on from the chosen tab", (await tabOf(page)) === "New" && (await gameOf(page)) !== chosen);
      const after = await change(page, TURN * 2);
      check("then it is back to its usual time", after !== null && after < TURN + 1000, after);
    })(),
    (async () => {
      const page = await open();
      await page.getByRole("button", { name: "Stop changing games" }).click();
      check("the stop button stops it", (await change(page, TURN + 2500)) === null);
      const before = await gameOf(page);
      await page.getByRole("button", { name: "Next game" }).click();
      check("next still works while stopped", (await gameOf(page)) !== before);
      await page.getByRole("button", { name: "Keep changing games" }).click();
      await page.getByRole("tabpanel").hover();
      check("it waits while someone looks at the row", (await change(page, CHOSEN + 2000)) === null);
    })(),
    (async () => {
      const page = await open({ reducedMotion: "reduce" });
      check("it stays still for people who ask for less motion", (await change(page, TURN + 2500)) === null);
    })(),
    (async () => {
      const page = await open({ colorScheme: "dark" });
      const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
      check("the first visit follows the device", (await theme()) === "dark");
      await page.emulateMedia({ colorScheme: "light" });
      await page.waitForTimeout(300);
      check("and follows it when it changes", (await theme()) === "light");
      await page.getByRole("button", { name: "Dark mode" }).click();
      check("the button changes it", (await theme()) === "dark");
      await page.reload();
      check("the choice wins over the device after a reload", (await theme()) === "dark");
      await page.goto(`${BASE}/games`);
      check("and on other pages", (await theme()) === "dark");
    })(),
  ]);
  await browser.close();
  console.log(failures ? `${failures} FAILED` : "all passed");
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error("FAIL", e.message);
  process.exit(1);
});
