// Scores that arrive late, twice or out of order count for the match they were played in.
// Uses a real Unity build of abyssal-relics (public/builds). Same setup as passes-flow.js.
const { chromium } = require("playwright-core");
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
  const open = async (url) => {
    const page = await (await browser.newContext({ bypassCSP: true, locale: "en-US", viewport: { width: 1280, height: 900 } })).newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => check("no page error", false, e.message.slice(0, 300)));
    await page.addInitScript(() =>
      window.addEventListener("TailoredUnityEvent", (e) => e.detail.type === "OnUnityReady" && (window.__ready = (window.__ready ?? 0) + 1)));
    await page.goto(url);
    return page;
  };
  const emit = (page, type, payload = {}) =>
    page.evaluate((detail) => window.dispatchEvent(new CustomEvent("TailoredUnityEvent", { detail })), { type, payload });
  const ready = (page, n) => page.waitForFunction((k) => (window.__ready ?? 0) >= k, n, { timeout: 60000 });

  const host = await open(BASE);
  await host.getByRole("button", { name: "Host a party" }).click();
  await host.waitForURL("**/party/*");
  const code = host.url().split("/").pop();
  const guest = await open(host.url());
  await host.getByText("Players (2/8)").waitFor();
  const scores = async () =>
    (await sql(`select s.round_number as r, s.score_value::int as v from scores s join parties p on p.id = s.party_id where p.invite_code = '${code}' and s.user_id <> p.host_id order by 1`))
      .map((s) => `${s.r}:${s.v}`).join(" ");
  const stored = async (name, wanted) => {
    let now;
    for (let i = 0; i < 20 && (now = await scores()) !== wanted; i++) await host.waitForTimeout(250);
    check(name, now === wanted, `${now} instead of ${wanted}`);
  };

  await host.getByRole("button", { name: "Start for everyone" }).click();
  await Promise.all([ready(host, 1), ready(guest, 1)]);

  await guest.context().setOffline(true);
  await emit(guest, "SubmitScore", { score: 777 });
  await guest.waitForTimeout(8000);
  check("without a connection nothing arrives", (await scores()) === "");
  await guest.context().setOffline(false);
  await stored("the score arrives once the connection is back", "1:777");

  // The first score is slow on the network
  let sends = 0;
  await guest.route("**/rpc/submit_party_score", async (route) => {
    if (sends++ === 0) await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await emit(guest, "SubmitScore", { score: 50 });
  await emit(guest, "SubmitScore", { score: 20 });
  await guest.waitForTimeout(2500);
  await stored("two quick scores arrive in order", "1:20");

  await host.getByRole("button", { name: "Finish and see standings" }).click();
  await guest.getByRole("heading", { name: "Standings" }).waitFor();
  const canvas = guest.locator("canvas");
  check("after the match the game is out of sight", !(await canvas.first().isVisible()) && (await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)));
  await guest.screenshot({ path: "late-standings.png" });
  await emit(guest, "SubmitScore", { score: 77 });
  await stored("a late score still counts", "1:77");

  await host.getByRole("button", { name: "Next game" }).click();
  await guest.locator("#chosen-title").waitFor();
  await emit(guest, "SubmitScore", { score: 80 });
  await stored("in the next lobby it still counts for its own round", "1:80");
  await emit(host, "NotifyGameEnded");
  await host.waitForTimeout(800);
  check("the old game cannot move the party", (await host.locator("#chosen-title").count()) === 1);

  await host.getByRole("button", { name: "Start for everyone" }).click();
  await Promise.all([ready(host, 2), ready(guest, 2)]);
  check("only the new game is on the page", (await guest.locator("canvas").count()) === 1 && (await canvas.isVisible()), `${await guest.locator("canvas").count()} canvases`);
  await emit(guest, "SubmitScore", { score: 9 });
  await stored("a new match has its own score", "1:80 2:9");

  await host.getByRole("button", { name: "Finish and see standings" }).click();
  await guest.getByRole("heading", { name: "Standings" }).waitFor();
  await guest.waitForTimeout(21500);
  check("the finished game leaves after 20 seconds", (await guest.locator("canvas").count()) === 0, `${await guest.locator("canvas").count()} canvases`);

  await host.getByRole("button", { name: "Play again" }).click();
  await Promise.all([ready(host, 3), ready(guest, 3)]);
  await host.getByRole("button", { name: "Change game" }).click();
  await guest.locator("#chosen-title").waitFor();
  await guest.waitForTimeout(1500);
  check("leaving halfway closes the game at once", (await guest.locator("canvas").count()) === 0);

  await browser.close();
  console.log(failures ? `${failures} failed` : "all passed");
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error("FAIL", e.message);
  process.exit(1);
});
