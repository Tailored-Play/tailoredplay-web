// Every page in both languages, on a computer and on a phone: accessibility, sideways
// scroll, page errors and screenshots. Then the passes window. Local mode.
const { chromium } = require("playwright-core");
const axe = require("fs").readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const BASE = process.env.BASE ?? "http://localhost:3055";
const PATHS = ["", "games", "games/abyssal-relics", "passes", "account", "help", "contact", "terms", "privacy", "refunds", "arrepentimiento", "baja", "nope"];
// THEME=dark checks the dark theme
const DARK = process.env.THEME === "dark";
let failures = 0;
const check = (name, ok, extra = "") => {
  if (!ok) failures++;
  console.log(ok ? "ok  " : "FAIL", name, extra);
};

(async () => {
  const browser = await chromium.launch({ channel: process.env.CHANNEL ?? "chrome", headless: true });
  const visit = async (size, viewport, locale) => {
    const page = await (await browser.newContext({ viewport, locale, colorScheme: DARK ? "dark" : "light" })).newPage();
    const name = `${size} ${locale.slice(0, 2)}`;
    page.on("pageerror", (e) => check(`${name}: no page error`, false, e.message.slice(0, 200)));
    const inspect = async (label) => {
      await page.evaluate(axe);
      const found = await page.evaluate(() =>
        axe.run().then((r) => r.violations.map((v) => `${v.id} x${v.nodes.length} ${v.nodes[0].html.slice(0, 110)}`))
      );
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      check(`${name}: ${label}`, found.length === 0 && wide <= 0, [...found, wide > 0 ? `${wide}px too wide` : ""].join(" | "));
      await page.screenshot({ path: `${DARK ? "dark" : "ui"}-${size}-${locale.slice(0, 2)}-${label.replace(/\W/g, "-")}.png`, fullPage: true });
    };
    for (const path of PATHS) {
      await page.goto(`${BASE}/${path}`);
      await page.waitForTimeout(700);
      await inspect(path || "home");
    }
    await page.goto(BASE);
    await page.locator("main button").first().click();
    await page.waitForURL("**/party/*");
    await page.waitForTimeout(1200);
    await inspect("party");
    return page;
  };
  const [page] = await Promise.all([
    visit("computer", { width: 1366, height: 768 }, "en-US"),
    visit("computer", { width: 1366, height: 768 }, "es-AR"),
    visit("phone", { width: 375, height: 812 }, "es-AR"),
  ]);

  // Sideways phones and tablets: every page fits the width
  const between = await (await browser.newContext({ locale: "es-AR" })).newPage();
  for (const width of [568, 640, 704, 740, 844, 932, 1024]) {
    await between.setViewportSize({ width, height: 390 });
    const tooWide = [];
    for (const path of ["", "games", "account", "passes"]) {
      await between.goto(`${BASE}/${path}`);
      await between.locator("header img").waitFor();
      const extra = await between.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (extra > 0) tooWide.push(`/${path} by ${extra}px`);
    }
    check(`${width}px wide: nothing sticks out`, tooWide.length === 0, tooWide.join(", "));
  }

  // The passes window, from a party with ads on
  await page.evaluate(() => {
    const m = JSON.parse(localStorage.tp_monetization_v1);
    m.ads_enabled_globally = true;
    localStorage.tp_monetization_v1 = JSON.stringify(m);
  });
  await page.reload();
  await page.getByRole("button", { name: "Remove ads" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  for (let i = 0; i < 20; i++) await page.keyboard.press("Tab");
  check("the window keeps focus", await page.evaluate(() => Boolean(document.activeElement.closest("[role=dialog]"))));
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  check("Escape closes the window", true);

  await browser.close();
  console.log(failures ? `${failures} FAILED` : "all passed");
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error("STOPPED", e.message.slice(0, 600));
  process.exit(1);
});
