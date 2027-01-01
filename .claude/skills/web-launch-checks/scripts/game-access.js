// A game for chosen people: the admin gives it, that person hosts it, and their guest plays along,
// while everyone else still sees "Coming soon", or nothing when it is hidden.
// Same setup as passes-flow.js. It changes the games of that database, so run it alone.
const { chromium } = require("playwright-core");
const axe = require("fs").readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const BASE = process.env.BASE ?? "http://localhost:3068";
const SUPA = process.env.SUPA ?? "http://localhost:3056";
let failures = 0;
const check = (name, ok, extra = "") => {
  if (!ok) failures++;
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : extra);
};
const sql = async (text) => (await fetch(`${SUPA}/sql`, { method: "POST", body: JSON.stringify({ sql: text }) })).json();
const SLUG = "only-for-some";

(async () => {
  await sql(`delete from games where slug = '${SLUG}'`);
  await sql(`insert into games (slug, title, description, is_published, coming_soon, min_players, max_players, r2_base_url) values ('${SLUG}', 'Only For Some', 'A test game', true, true, 2, 8, '/builds/nothing-here')`);
  const browser = await chromium.launch({ channel: process.env.CHANNEL ?? "chrome", headless: true });
  const open = async (url, options = {}) => {
    const context = await browser.newContext({ bypassCSP: true, locale: "en-US", colorScheme: process.env.THEME ?? "light", viewport: { width: 1280, height: 900 }, ...options });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => check("no page error", false, e.message.slice(0, 300)));
    await page.goto(url);
    return page;
  };
  const signIn = async (email) => {
    const page = await open(`${BASE}/account`);
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Send me a code" }).click();
    await page.getByLabel("Code from the email").fill("123456");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByText("Signed in as").waitFor();
    return page;
  };
  const seen = (locator) => locator.first().waitFor().then(() => true, () => false);
  const gamePage = `${BASE}/games/${SLUG}`;
  const early = (page) => page.getByText("Early access for you");
  const hostButton = (page) => page.getByRole("button", { name: "Host this game" });

  const stamp = Date.now();
  const [admin, tester, guest] = await Promise.all([
    signIn(`access-admin-${stamp}@example.com`),
    signIn(`access-tester-${stamp}@example.com`),
    open(BASE, { locale: "es-AR" }),
  ]);
  await sql(`update profiles set role = 'admin' where id = (select id from auth.users where email = 'access-admin-${stamp}@example.com')`);

  await tester.goto(gamePage);
  check("without it the game is coming soon", await seen(tester.getByText("Coming soon")));
  check("and cannot be hosted", (await hostButton(tester).count()) === 0);

  await admin.goto(`${BASE}/admin`);
  await admin.getByRole("button", { name: "Give games" }).click();
  const row = admin.getByRole("listitem").filter({ hasText: `access-tester-${stamp}@example.com` });
  const give = async (who) => {
    await admin.getByLabel("Email or username").fill(who);
    await admin.getByRole("combobox", { name: /^Game/ }).selectOption({ label: "Only For Some (coming soon)" });
    await admin.getByRole("button", { name: "Give game", exact: true }).click();
  };
  await give("nobody-at-all");
  check("an unknown username says so", await seen(admin.getByText(/Nobody has this username/)));
  await give(`  Access-Tester-${stamp}@Example.com `);
  check("the admin gives the game", await seen(admin.getByText(/can now host Only For Some/)));
  check("and sees who has it", await seen(row));
  await give(`access-later-${stamp}@example.com`);
  check("an email without an account waits", await seen(admin.getByText("Waiting for their first sign-in")));
  const later = await signIn(`access-later-${stamp}@example.com`);
  await later.goto(gamePage);
  check("the game is there after the first sign-in", await seen(early(later)));
  await later.context().close();
  await admin.reload();
  await admin.getByRole("button", { name: "Give games" }).click();
  await row.waitFor();
  check("and nobody waits anymore", (await admin.getByText("Waiting for their first sign-in").count()) === 0);
  await admin.evaluate(axe);
  const found = await admin.evaluate(() => axe.run().then((r) => r.violations.map((v) => `${v.id} ${v.nodes[0].html.slice(0, 120)}`)));
  check("the admin page is accessible", found.length === 0, found.join(" | "));
  await row.scrollIntoViewIfNeeded();
  await admin.screenshot({ path: "access-admin.png" });

  // Also as a hidden game
  for (const state of ["coming soon", "hidden"]) {
    if (state === "hidden") await sql(`update games set is_published = false, coming_soon = false where slug = '${SLUG}'`);
    await tester.goto(gamePage);
    check(`${state}: the tester has early access`, await seen(early(tester)));
    if (state === "coming soon") await tester.screenshot({ path: "access-tester.png" });
    await guest.goto(gamePage);
    await guest.waitForTimeout(1500);
    check(`${state}: nobody else has it`, (await guest.getByText("Acceso anticipado para vos").count()) === 0 && (await guest.getByRole("button", { name: "Crear una fiesta con este juego" }).count()) === 0);
    await hostButton(tester).click();
    await tester.waitForURL("**/party/*");
    check(`${state}: the lobby has it chosen`, (await tester.locator("#chosen-title").innerText()) === "Only For Some");
    await guest.goto(tester.url());
    check(`${state}: the guest sees it in the lobby`, await seen(guest.locator("#chosen-title", { hasText: "Only For Some" })));
    await tester.getByText("Players (2/8)").waitFor();
    await tester.getByRole("button", { name: "Start for everyone" }).click();
    check(`${state}: it starts for both`, (await seen(tester.getByText("Credits of this game"))) && (await seen(guest.getByText("Créditos de este juego"))));
    await tester.getByRole("button", { name: "Change game" }).click();
    await tester.locator("#chosen-title").waitFor();
  }

  // The guest hosts, and the tester is only a guest there
  await guest.goto(BASE);
  await guest.getByRole("button", { name: "Crear una fiesta", exact: false }).first().click();
  await guest.waitForURL("**/party/*");
  await guest.locator("#chosen-title").waitFor();
  check("another host does not get it from the tester", (await guest.getByText("Only For Some").count()) === 0);

  await row.getByRole("button", { name: /^Take back Only For Some from/ }).click();
  check("the admin takes it back", await seen(admin.getByText(/can no longer host Only For Some/)));
  await tester.goto(gamePage);
  check("then a hidden game is gone", await seen(tester.getByText("This game is not here")));

  await sql(`delete from games where slug = '${SLUG}'`);
  await browser.close();
  console.log(failures ? `${failures} failed` : "all passed");
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error("FAIL", e.message);
  process.exit(1);
});
