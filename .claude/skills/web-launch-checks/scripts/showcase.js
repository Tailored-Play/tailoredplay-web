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
      on conflict (slug) do update set is_published = true`);
    await sql(`insert into game_tag_links select g.id, t.id from games g, game_tags t
      where g.slug like 'check-%' and t.slug = case when g.min_age = 6 then 'funny' else 'tense' end on conflict do nothing`);
  }
  const browser = await chromium.launch({ channel: process.env.CHANNEL ?? "chrome", headless: true });
  const visit = async (size, viewport, locale) => {
    const page = await (await browser.newContext({ viewport, locale, colorScheme: process.env.THEME ?? "light", bypassCSP: Boolean(SUPA) })).newPage();
    page.setDefaultTimeout(10000);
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

    // Home: one row of games, tabs, and a heart that makes its own tab
    await page.goto(BASE);
    const tab = (en, spanish) => page.getByRole("tab", { name: t(en, spanish), exact: true });
    const row = page.getByRole("tabpanel").getByRole("listitem");
    await tab("New", "Nuevos").waitFor();
    const before = (await row.first().innerText()).trim();
    await tab("New", "Nuevos").click();
    ok("a tab changes the row", SUPA || (await row.first().innerText()).trim() !== before);
    await page.keyboard.press("ArrowRight");
    // The database has no rounds yet, so there only "New" has games
    ok("arrow keys change the tab", SUPA || (await tab("New", "Nuevos").getAttribute("aria-selected")) === "false");
    await tab("New", "Nuevos").click();
    const title = (await row.nth(1).locator("h3").innerText()).trim();
    const favorites = tab("Favorites", "Favoritos");
    ok("no favorites tab before the first heart", (await favorites.count()) === 0);
    await page.getByRole("button", { name: t(`${title}, favorite`, `${title}, favorito`) }).first().click();
    await favorites.click();
    ok("the favorite is in its tab", (await row.count()) === 1 && (await row.first().innerText()).includes(title));
    const top = await page.locator("#how-title").evaluate((e) => e.getBoundingClientRect().top + scrollY);
    ok("the steps start within two computer screens", size === "phone" || top < 768 * 2, `${top}px`);
    await page.waitForTimeout(500);
    await inspect("home");
    await page.reload();
    await favorites.waitFor({ timeout: 8000 }).catch(() => {});
    ok("the favorite is still there after a reload", (await favorites.count()) === 1);

    // Finder: sliders, by keyboard as well
    await page.goto(`${BASE}/games`);
    const slide = async (en, spanish, key, times) => {
      const thumb = page.getByRole("slider", { name: t(en, spanish), exact: true });
      await thumb.focus();
      for (let i = 0; i < times; i++) await page.keyboard.press(key);
      return thumb.getAttribute("aria-valuetext");
    };
    ok("players slider", (await slide("Players", "Jugadores", "ArrowRight", 4)) === "5");
    ok("time slider", (await slide("Time to play", "Tiempo para jugar", "ArrowRight", 5)) === "45 min");
    ok("youngest slider", (await slide("Youngest", "Menor", "ArrowRight", 4)) === "25");
    ok("oldest slider", (await slide("Oldest", "Mayor", "ArrowLeft", 2)) === "55");
    ok("the ages cannot cross", (await slide("Oldest", "Mayor", "ArrowLeft", 9)) === "25");
    await slide("Oldest", "Mayor", "ArrowRight", 3);
    // Each thumb can be grabbed with the mouse where both share the line
    const line = await page.getByRole("slider", { name: t("Youngest", "Menor") }).boundingBox();
    const at = (i) => [line.x + 14 + ((line.width - 28) * i) / 9, line.y + line.height / 2];
    await page.mouse.move(...at(4));
    await page.mouse.down();
    await page.mouse.move(...at(3), { steps: 4 });
    await page.mouse.up();
    ok("the mouse moves the youngest", (await slide("Youngest", "Menor", "ArrowLeft", 0)) === "18");
    ok("the oldest stayed", (await slide("Oldest", "Mayor", "ArrowLeft", 0)) === "55");

    const cards = page.locator("section[aria-labelledby=results-title] article");
    const facts = await cards.locator("p").allInnerTexts();
    const ranges = facts.flatMap((f) => {
      const m = f.match(/(\d+)–(\d+)\D+(\d+) min/);
      return m ? [m.slice(1).map(Number)] : [];
    });
    ok(
      `the ${ranges.length} results have room and time`,
      ranges.length > 0 && ranges.every(([min, max, mins]) => min <= 5 && 5 <= max && mins <= 45),
      JSON.stringify(ranges)
    );
    await page.reload();
    ok("the search is still there after a reload", (await slide("Players", "Jugadores", "ArrowRight", 0)) === "5");

    // Tags: a game needs one of the chosen ones
    const all = await cards.count();
    await page.getByRole("button", { name: t("Any kind of game", "Cualquier tipo de juego") }).click();
    const tag = (en, spanish) => page.getByRole("button", { name: t(en, spanish), exact: true });
    await tag("Tense", "Tenso").click();
    const tense = await cards.count();
    ok("a tag leaves fewer games", tense > 0 && tense < all, `${tense} of ${all}`);
    await inspect("tags");
    await tag("Funny", "Divertido").first().click();
    ok("a second tag adds games", (await cards.count()) > tense);
    await tag("Tense", "Tenso").last().click();
    await tag("Funny", "Divertido").last().click();
    ok("no tags shows them all again", (await cards.count()) === all);

    // A queue, and changes to it
    const panel = page.locator("section[aria-labelledby=queue-title]");
    const total = async () => Number((await panel.getByRole("status").innerText()).match(/\d+/)[0]);
    const names = async () => (await panel.locator("li .truncate").allInnerTexts()).join();
    ok("no queue before asking", (await panel.locator("li").count()) === 0);
    await page.getByRole("button", { name: t("Make me a queue", "Armame una lista") }).click();
    ok("the queue nearly fills 45 minutes", (await total()) <= 45 && (await total()) >= 35, String(await total()));
    const mixes = new Set([await names()]);
    for (let i = 0; i < 4; i++) {
      await panel.getByRole("button", { name: t("Another mix", "Otra combinación") }).click();
      mixes.add(await names());
      if ((await total()) > 45) ok("a mix stays in time", false);
    }
    ok("another mix changes it", mixes.size > 1);
    const add = page.getByRole("button", { name: t("Add to the queue", "Agregar a la lista") });
    while ((await panel.locator("li").count()) < 2) await add.first().click();
    const [one, two] = (await names()).split(",");
    await panel.getByRole("button", { name: t(`Play ${one} later`, `Jugar ${one} después`) }).click();
    ok("a game can move down", (await names()).startsWith(`${two},${one}`));
    const count = await panel.locator("li").count();
    await panel.getByRole("button", { name: t(`Take out ${one}`, `Sacar ${one}`) }).click();
    ok("a game can be taken out", (await panel.locator("li").count()) === count - 1);
    await add.first().click();
    ok("a game can be added", (await panel.locator("li").count()) === count);

    // Luck
    await page.getByRole("button", { name: t("Random game", "Juego al azar") }).click();
    const dialog = page.getByRole("dialog");
    const lucky = await dialog.locator("h2").innerText();
    await inspect("random");
    await dialog.getByRole("button", { name: t("Pick another", "Elegir otro") }).click();
    ok("luck picks another game", (await dialog.locator("h2").innerText()) !== lucky);
    await page.keyboard.press("Escape");
    ok("Escape closes it", (await dialog.count()) === 0);
    await inspect("games");

    // A party that plays it
    const planned = (await names()).split(",");
    await panel.getByRole("button", { name: t("Host this queue", "Crear fiesta con esta lista") }).click();
    await page.waitForURL("**/party/*");
    const queue = page.locator("section[aria-labelledby=queue-title]");
    await queue.waitFor();
    ok("the party has the same games in order", (await queue.locator("li .truncate").allInnerTexts()).join() === planned.join());
    ok("the first game is chosen", (await page.locator("#chosen-title").innerText()) === planned[0]);
    const start = page.getByRole("button", { name: t("Start for everyone", "Iniciar para todos") });
    ok("nobody can start alone", await start.isDisabled());
    ok("the host sees the time", /0 min\s*(of|de) 45/.test(await page.locator("body").innerText()));
    await inspect("party");
    await queue.getByRole("button", { name: t(`Play ${planned[0]} later`, `Jugar ${planned[0]} después`) }).click();
    await page.waitForFunction((n) => document.querySelector("section[aria-labelledby=queue-title] li .truncate")?.textContent === n, planned[1], { timeout: 8000 }).catch(() => {});
    ok("the host can change the queue in the party", (await queue.locator("li .truncate").first().innerText()) === planned[1]);
    await queue.getByRole("button", { name: t(`Play ${planned[0]} earlier`, `Jugar ${planned[0]} antes`) }).click();
    await page.waitForFunction((n) => document.querySelector("section[aria-labelledby=queue-title] li .truncate")?.textContent === n, planned[0], { timeout: 8000 }).catch(() => {});
    await page.getByRole("button", { name: t("Random game", "Juego al azar") }).click();
    await page.waitForFunction((n) => document.querySelector("#chosen-title")?.textContent !== n, planned[0], { timeout: 8000 }).catch(() => {});
    ok("luck picks a game in the party", (await page.locator("#chosen-title").innerText()) !== planned[0]);
    await queue.getByRole("button", { name: new RegExp(`(Play this now|Jugar este ahora).*${planned[0]}$`) }).click();
    await page.waitForFunction((n) => document.querySelector("#chosen-title")?.textContent === n, planned[0], { timeout: 8000 }).catch(() => {});

    // Two players, and a game that asks for silence
    if (!SUPA && size === "computer") {
      const guest = await page.context().newPage();
      await guest.goto(page.url());
      const quiet = page.getByRole("button", { name: /(Choose|Elegir).*Signal Lost/ });
      if (await quiet.count()) await quiet.click();
      await page.getByText(t("needs at least 4 players", "necesita al menos 4 jugadores")).waitFor();
      ok("a game for four does not start with two", await start.isDisabled());
      await page.evaluate(() => {
        const games = JSON.parse(localStorage.tp_games_v1);
        games[0].needs_mute = true;
        localStorage.tp_games_v1 = JSON.stringify(games);
      });
      await Promise.all([page.reload(), guest.reload()]);
      await page.getByRole("button", { name: /(Choose|Elegir).*Abyssal Relics/ }).click();
      await page.waitForFunction(() => document.querySelector("#chosen-title")?.textContent === "Abyssal Relics");
      await start.click();
      for (const [who, p] of [["host", page], ["guest", guest]]) {
        const muted = p.getByRole("button", { name: t("I'm muted and ready", "Silencio y listo") });
        await muted.waitFor({ timeout: 15000 }).catch(() => {});
        ok(`the ${who} is asked to mute`, (await muted.count()) === 1);
        if (who === "host") await page.screenshot({ path: `show-mute-${locale}.png` });
        await muted.click({ timeout: 5000 }).catch(() => {});
      }
      await guest.close();
      await page.waitForTimeout(500);
    }

    // Pretend the first game was played
    const code = page.url().split("/").pop();
    if (SUPA) {
      await sql(`with p as (update parties set status = 'leaderboard', current_game_id = game_queue[1] where invite_code = '${code}' returning *)
        insert into scores (party_id, game_id, user_id, score_value, party_points) select id, current_game_id, host_id, 5, 100 from p`);
    } else {
      await page.evaluate((c) => {
        const parties = JSON.parse(localStorage.tp_parties_v1);
        const p = parties.find((x) => x.invite_code === c);
        p.status = "leaderboard";
        p.current_game_id = p.game_queue[0];
        localStorage.tp_parties_v1 = JSON.stringify(parties);
        localStorage.tp_scores_v1 = JSON.stringify([{ id: "s", party_id: p.id, game_id: p.current_game_id, user_id: p.host_id, round_number: 1, score_value: 5, party_points: 100, recorded_at: new Date().toISOString() }]);
      }, code);
    }
    await page.reload();
    await page.getByRole("button", { name: t(`Next: ${planned[1]}`, `Sigue: ${planned[1]}`) }).click();
    await page.waitForFunction((next) => document.querySelector("#chosen-title")?.textContent === next, planned[1], { timeout: 8000 }).catch(() => {});
    ok("the standings lead to the next game", (await page.locator("#chosen-title").innerText()) === planned[1]);
  };
  // The last search follows an account to another device
  const sameSearch = async () => {
    const signIn = async () => {
      const page = await (await browser.newContext({ locale: "en-US", bypassCSP: true })).newPage();
      await page.goto(`${BASE}/account`);
      await page.getByLabel("Email", { exact: true }).fill("search@example.com");
      await page.getByRole("button", { name: "Send me a code" }).click();
      await page.getByLabel("Code from the email").fill("123456");
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.getByText("Signed in as").waitFor();
      await page.goto(`${BASE}/games`);
      const slider = page.getByRole("slider", { name: "Players", exact: true });
      await slider.waitFor();
      await page.waitForTimeout(1500);
      return { page, slider };
    };
    const one = await signIn();
    await one.slider.focus();
    for (let i = 0; i < 5; i++) await one.page.keyboard.press("ArrowRight");
    await one.page.waitForTimeout(1800);
    const two = await signIn();
    const text = await two.slider.getAttribute("aria-valuetext");
    check("database: a second device shows the same search", text === "6", text);
  };
  const results = await Promise.allSettled([
    ...(SUPA ? [sameSearch()] : []),
    visit("computer", { width: 1366, height: 768 }, "en-US"),
    visit("computer", { width: 1366, height: 768 }, "es-AR"),
    ...(SUPA ? [] : [visit("phone", { width: 375, height: 812 }, "es-AR")]),
  ]);
  results.forEach((r) => r.status === "rejected" && check("finished", false, r.reason.message.slice(0, 600)));
  await browser.close();
  console.log(failures ? `${failures} FAILED` : "all passed");
  process.exit(failures ? 1 : 0);
})();
