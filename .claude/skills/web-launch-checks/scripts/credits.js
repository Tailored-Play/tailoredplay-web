// The credits page and its links, in both languages and on a phone. Local mode or a database.
const { chromium } = require("playwright-core");
const axe = require("fs").readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const BASE = process.env.BASE ?? "http://localhost:3068";
(async () => {
  let failures = 0;
  const browser = await chromium.launch({ channel: process.env.CHANNEL ?? "chrome", headless: true });
  await Promise.all(
    [["en-US", 1280, "light"], ["es-AR", 390, "dark"]].map(async ([locale, width, colorScheme]) => {
      const check = (name, ok, extra = "") => {
        if (!ok) failures++;
        console.log(ok ? "ok  " : "FAIL", locale, name, ok ? "" : extra);
      };
      const page = await (await browser.newContext({ bypassCSP: true, locale, colorScheme, viewport: { width, height: 900 } })).newPage();
      page.setDefaultTimeout(15000);
      await page.goto(`${BASE}/games/abyssal-relics`);
      await page.getByRole("link", { name: /^(Credits of this game|Créditos de este juego)$/ }).click();
      await page.waitForURL("**/credits#abyssal-relics");
      const game = page.locator("section#abyssal-relics");
      await game.getByRole("link", { name: "CC BY 4.0" }).waitFor();
      check("the game's own list is there", (await game.innerText()).includes("Lucas Martinic"));
      await page.locator("summary").first().click();
      check("every model has its link", (await game.locator("details a").count()) === 60);
      for (const s of await page.locator("summary").all()) if (!(await s.evaluate((e) => e.parentElement.open))) await s.click();
      check("full licences open", /Permission is hereby granted/.test(await page.locator("article").innerText()));
      check("nothing is wider than the screen", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.evaluate(axe);
      const found = await page.evaluate(() => axe.run().then((r) => r.violations.map((v) => `${v.id} ${v.nodes[0].html.slice(0, 120)}`)));
      check("accessible", found.length === 0, found.join(" | "));
      await page.screenshot({ path: `credits-${locale}.png`, fullPage: false });
    })
  );
  await browser.close();
  console.log(failures ? `${failures} failed` : "all passed");
  process.exitCode = failures ? 1 : 0;
})();
