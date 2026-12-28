// The showcase, the finder and a party that plays a line-up.
// Without SUPA: a local build with NEXT_PUBLIC_SAMPLE_GAMES=true.
// With SUPA (test-supabase.mjs): a build against it. Adds ten games to that database.
const { chromium } = require("playwright-core");
const axe = require("fs").readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const BASE = process.env.BASE ?? "http://localhost:3001";
const SUPA = process.env.SUPA;
let failures = 0;
const check = (name, ok, extra = "") => {
  if (!ok) failures++;
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : extra);
};
const sql = async (text) =>
  (await fetch(`${SUPA}/sql`, { method: "POST", body: JSON.stringify({ sql: text }) })).json();

(async () => {
  if (SUPA) {
    await sql(`insert into games (slug, title, is_published, min_players, max_players, ideal_duration_mins, min_age, experience, r2_base_url)
      select 'check-' || n, 'Check ' || n, true, 2, 4 + n, 4 + n * 3, 6 + n % 3 * 6, 1 + n % 3, '/builds/none' from generate_series(1, 10) n
      on conflict (slug) do nothing`);
  }
  const browser = await chromium.launch({ channel: process.env.CHANNEL ?? "chrome", headless: true });
  const visit = async (size, viewport, locale) => {
    const page = await (await browser.newContext({ viewport, locale, bypassCSP: Boolean(SUPA) })).newPage();
    const name = `${SUPA ? "database" : "local"} ${size} ${locale.slice(0, 2)}`;
    const ok = (label, isOk, extra) => check(`${name}: ${label}`, isOk, extra);
    page.on("pageerror", (e) => ok("no page error", false, e.message.slice(0, 200)));
    const inspect = async (label) => {
      await page.evaluate(axe);
      const found = await page.evaluate(() =>
        axe.run().then((r) => r.violations.map((v) => `${v.id} x${v.nodes.length} ${v.nodes[0].html.slice(0, 140)}`))
      );
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      ok(`${label} is accessible and fits`, found.length === 0 && wide <= 0, `${found.join(" | ")} ${wide}px`);
      // Pictures further down can still be on their way
      await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth), null, { timeout: 8000 }).catch(() => ok(`${label} shows every picture`, false));
      await page.screenshot({ path: `show-${name.replace(/ /g, "-")}-${label}.png`, fullPage: true });
    };
    const es = locale.startsWith("es");
    const t = (en, spanish) => (es ? spanish : en);

    // Home: the stage, and a heart that makes its own row
    await page.goto(BASE);
    const stage = page.getByRole("group", { name: t("Choose the game on stage", "Elegí el juego del escenario") });
    await stage.waitFor();
    const second = stage.getByRole("button").nth(1);
    const title = (await second.innerText()).trim();
    await second.click();
    ok("the strip changes the game on stage", await page.locator("article h3", { hasText: title }).first().isVisible());
    const favorites = page.getByRole("heading", { name: t("Your favorites", "Tus favoritos") });
    ok("no favorites row before the first heart", (await favorites.count()) === 0);
    await page.getByRole("button", { name: t(`${title}, favorite`, `${title}, favorito`) }).first().click();
    await favorites.waitFor();
    await page.waitForTimeout(700);
    await inspect("home");
    await page.reload();
    await favorites.waitFor({ timeout: 8000 }).catch(() => {});
    ok("the favorite is still there after a reload", (await favorites.count()) === 1);

    // Finder
    await page.goto(`${BASE}/games`);
    const pick = (en, spanish, value) => page.getByLabel(t(en, spanish)).selectOption(value);
    await pick("How many are you?", "¿Cuántos son?", "5");
    await pick("How much time?", "¿Cuánto tiempo hay?", "45");
    await pick("Who is the youngest?", "¿Quién es el menor?", "13");
    const cards = page.locator("section[aria-labelledby=results-title] article");
    const facts = await cards.locator("p").allInnerTexts();
    const ranges = facts.flatMap((f) => f.match(/(\d+)–(\d+)\D+(\d+) min/)?.slice(1).map(Number) ? [f.match(/(\d+)–(\d+)\D+(\d+) min/).slice(1).map(Number)] : []);
    ok(
      `the ${ranges.length} results have room and time`,
      ranges.length > 0 && ranges.every(([min, max, mins]) => min <= 5 && 5 <= max && mins <= 45),
      JSON.stringify(ranges)
    );
    const panel = page.locator("section[aria-labelledby=lineup-title]");
    const total = async () => Number((await panel.getByRole("status").innerText()).match(/\d+/)[0]);
    const names = async () => (await panel.locator("li .truncate").allInnerTexts()).join();
    const first = await names();
    ok("the line-up nearly fills 45 minutes", (await total()) <= 45 && (await total()) >= 38, String(await total()));
    const mixes = new Set([first]);
    for (let i = 0; i < 4; i++) {
      await panel.getByRole("button", { name: t("Another mix", "Otra combinación") }).click();
      mixes.add(await names());
      if ((await total()) > 45) ok("a mix stays in time", false);
    }
    ok("another mix changes it", mixes.size > 1);
    const count = await panel.locator("li").count();
    await panel.locator("li button").first().click();
    ok("a game can be taken out", (await panel.locator("li").count()) === count - 1);
    await page.getByRole("button", { name: t("Add to the line-up", "Agregar a la lista") }).first().click();
    ok("a game can be added", (await panel.locator("li").count()) === count);
    await inspect("games");

    // A party that plays it
    const planned = (await names()).split(",");
    await panel.getByRole("button", { name: t("Host this line-up", "Crear fiesta con esta lista") }).click();
    await page.waitForURL("**/party/*");
    const lineup = page.locator("section[aria-labelledby=lineup-title]");
    await lineup.waitFor();
    ok("the party has the same games in order", (await lineup.locator("li .truncate").allInnerTexts()).join() === planned.join());
    ok("the first game is chosen", (await page.locator("#chosen-title").innerText()) === planned[0]);
    await inspect("party");

    // Pretend the first game was played
    const code = page.url().split("/").pop();
    if (SUPA) {
      await sql(`with p as (update parties set status = 'leaderboard' where invite_code = '${code}' returning *)
        insert into scores (party_id, game_id, user_id, score_value, party_points) select id, current_game_id, host_id, 5, 100 from p`);
    } else {
      await page.evaluate((c) => {
        const parties = JSON.parse(localStorage.tp_parties_v1);
        const p = parties.find((x) => x.invite_code === c);
        p.status = "leaderboard";
        localStorage.tp_parties_v1 = JSON.stringify(parties);
        localStorage.tp_scores_v1 = JSON.stringify([{ id: "s", party_id: p.id, game_id: p.current_game_id, user_id: p.host_id, round_number: 1, score_value: 5, party_points: 100, recorded_at: new Date().toISOString() }]);
      }, code);
    }
    await page.reload();
    await page.getByRole("button", { name: t(`Next: ${planned[1]}`, `Sigue: ${planned[1]}`) }).click();
    await page.waitForFunction((next) => document.querySelector("#chosen-title")?.textContent === next, planned[1], { timeout: 8000 }).catch(() => {});
    ok("the standings lead to the next game", (await page.locator("#chosen-title").innerText()) === planned[1]);
  };
  const results = await Promise.allSettled([
    visit("computer", { width: 1366, height: 768 }, "en-US"),
    visit("computer", { width: 1366, height: 768 }, "es-AR"),
    ...(SUPA ? [] : [visit("phone", { width: 375, height: 812 }, "es-AR")]),
  ]);
  results.forEach((r) => r.status === "rejected" && check("finished", false, r.reason.message.slice(0, 600)));
  await browser.close();
  console.log(failures ? `${failures} FAILED` : "all passed");
  process.exit(failures ? 1 : 0);
})();
