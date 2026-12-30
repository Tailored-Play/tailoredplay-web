// The waiting screen before a match: art, "I'm ready", the timer, and telling each game to start.
// What the game says (MatchPhase) is made up here. Needs a Unity build of abyssal-relics from before
// the ready step, because its complaint about the unknown StartMatch shows that it was told.
// Same setup as passes-flow.js. Do not run it together with another check.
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

(async () => {
  await sql("update games set is_published = (slug = 'abyssal-relics'), needs_mute = false");
  const browser = await chromium.launch({ channel: process.env.CHANNEL ?? "chrome", headless: true, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
  const open = async (url, options = {}) => {
    const context = await browser.newContext({ bypassCSP: true, locale: "en-US", colorScheme: process.env.THEME ?? "light", viewport: { width: 1280, height: 900 }, ...options });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.told = 0;
    page.on("console", (m) => /StartMatch/.test(m.text()) && page.told++);
    page.on("pageerror", (e) => check("no page error", false, e.message.slice(0, 300)));
    await page.addInitScript(() =>
      window.addEventListener("TailoredUnityEvent", (e) => e.detail.type === "OnUnityReady" && (window.__ready = (window.__ready ?? 0) + 1)));
    await page.goto(url);
    return page;
  };
  const phase = (page, name) =>
    page.evaluate((p) => window.dispatchEvent(new CustomEvent("TailoredUnityEvent", { detail: { type: "MatchPhase", payload: { phase: p } } })), name);
  const loaded = async (page, n) => {
    await page.waitForFunction((k) => (window.__ready ?? 0) >= k, n, { timeout: 60000 });
    await phase(page, "waiting");
  };
  const screen = (page) => page.locator("section[aria-labelledby=waiting-title]");
  const button = (page) => page.getByRole("button", { name: "I'm ready" });
  const says = async (page, text) => {
    const ok = await screen(page).getByRole("status").getByText(text).waitFor({ timeout: 8000 }).then(() => true, () => false);
    return [ok, ok ? "" : await screen(page).innerText().catch(() => "no screen")];
  };
  const gone = (page) => screen(page).waitFor({ state: "detached", timeout: 8000 }).then(() => true, () => false);

  const host = await open(BASE);
  await host.getByRole("button", { name: "Host a party" }).click();
  await host.waitForURL("**/party/*");
  const guest = await open(host.url());
  await host.getByText("Players (2/8)").waitFor();

  await host.getByRole("button", { name: "Start for everyone" }).click();
  await button(host).waitFor();
  await button(guest).click();
  check("a ready player shows at the host's", ...(await says(host, "1 of 2 ready")));
  await host.screenshot({ path: "ready-host.png" });
  await host.evaluate(axe);
  const found = await host.evaluate(() => axe.run().then((r) => r.violations.map((v) => `${v.id} ${v.nodes[0].html.slice(0, 160)}`)));
  check("the waiting screen is accessible", found.length === 0, found.join(" | "));
  await host.keyboard.press("Tab");
  await button(host).focus();
  await host.keyboard.press("Enter");
  check("everyone can be ready before the games load", ...(await says(host, "still loading")));
  await Promise.all([loaded(host, 1), loaded(guest, 1)]);
  check("the timer runs once all games are loaded", ...(await says(guest, "Starting in")));
  await says(host, "Starting the game");
  await host.waitForTimeout(1500);
  check("each page tells its own game", host.told > 0 && guest.told > 0, `${host.told} ${guest.told}`);
  await phase(host, "tutorial");
  check("the art goes when the game moves on", (await gone(host)) && (await screen(guest).count()) === 1);
  await phase(guest, "tutorial");
  check("each page follows its own game", await gone(guest));

  // Someone arrives in the middle
  const late = await open(host.url());
  await screen(late).waitFor();
  check("a late player is not asked to be ready", ...(await says(late, "Starting the game")));
  await loaded(late, 1);
  await late.waitForTimeout(1500);
  check("and their game is told to start", late.told > 0);
  await phase(late, "a-new-phase");
  check("an unknown phase counts as playing", await gone(late));

  await phase(guest, "playing");
  const toldBefore = guest.told;
  await guest.evaluate(() => {
    window.__flashes = 0;
    new MutationObserver(() => document.querySelector("section[aria-labelledby=waiting-title]") && window.__flashes++).observe(document.body, { childList: true, subtree: true });
  });
  await phase(guest, "waiting");
  await guest.waitForTimeout(1500);
  await phase(guest, "tutorial");
  await guest.waitForTimeout(3500);
  check("a short waiting on a bad connection does not flash the art", (await guest.evaluate(() => window.__flashes)) === 0);
  check("but the game is told again at once", guest.told > toldBefore);
  await phase(guest, "waiting");
  check("when too many leave, the page says so", ...(await says(guest, "Waiting for players to come back")));
  check("without asking again", (await button(guest).count()) === 0);
  await phase(guest, "playing");
  check("and the game comes back", await gone(guest));

  // Next round: one of the three never answers
  await host.getByRole("button", { name: "Finish and see standings" }).click();
  await host.getByRole("button", { name: "Play again" }).click();
  await button(host).waitFor();
  await button(host).click();
  await button(guest).click();
  await Promise.all([loaded(host, 2), loaded(guest, 2)]);
  const without = host.getByRole("button", { name: "Start without 1 player" });
  await without.waitFor();
  check("only the host can start without someone", (await guest.getByRole("button", { name: /Start without/ }).count()) === 0);
  await without.click();
  check("then the timer runs for everyone", ...(await says(late, /Starting/)));
  await Promise.all([says(host, "Starting the game"), says(guest, "Starting the game")]);
  await Promise.all([phase(host, "tutorial"), phase(guest, "tutorial")]);
  check("a new round starts the same way", (await gone(host)) && (await gone(guest)));

  // A page that reloads during the match
  await guest.reload();
  await loaded(guest, 1);
  check("after a reload nobody has to be ready again", ...(await says(guest, "Starting the game")));

  // A build that never says its phase must not stay behind the art
  await host.getByRole("button", { name: "Change game" }).click();
  await host.getByRole("button", { name: "Start for everyone" }).click();
  for (const page of [host, guest, late]) await button(page).click();
  await host.waitForFunction(() => window.__ready >= 3, null, { timeout: 60000 });
  const opened = await Promise.all([host, guest, late].map((page) => screen(page).waitFor({ state: "detached", timeout: 40000 }).then(() => true, () => false)));
  check("an old build still opens", opened.every(Boolean), (await Promise.all([host, guest, late].map(async (page) => `${await page.evaluate(() => window.__ready)} ${await screen(page).innerText().catch(() => "open")}`))).join(" | ").replace(/\s+/g, " "));

  // A guest whose live connection is slow, while the host starts at once
  await Promise.all([host, guest, late].map((page) => page.context().close()));
  const quick = await open(BASE);
  await quick.getByRole("button", { name: "Host a party" }).click();
  await quick.waitForURL("**/party/*");
  const slowContext = await browser.newContext({ bypassCSP: true, locale: "en-US" });
  const slow = await slowContext.newPage();
  await slow.addInitScript(() => {
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (data) {
      setTimeout(() => this.readyState === 1 && send.call(this, data), 1500);
    };
  });
  slow.goto(quick.url()).catch(() => {});
  await quick.getByText("Players (2/8)").waitFor();
  await quick.getByRole("button", { name: "Start for everyone" }).click();
  check("a guest who is still connecting sees the start", await button(slow).waitFor({ timeout: 10000 }).then(() => true, () => false));

  await browser.close();
  console.log(failures ? `${failures} failed` : "all passed");
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error("FAIL", e.message);
  process.exit(1);
});
