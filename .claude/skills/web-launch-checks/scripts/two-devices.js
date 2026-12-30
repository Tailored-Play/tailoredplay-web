// A host and a guest who share nothing but the database and the live channel:
// lobby, chat, lost messages, a dropped connection, a full Unity round.
// Needs test-supabase.mjs, a site built against it, and a Unity build of the game.
// GAME picks the game (its folder name); GAME_URL is where its files are.
const { chromium } = require("playwright-core");
const BASE = process.env.BASE ?? "http://localhost:3068";
const SUPA = process.env.SUPA ?? "http://localhost:3056";
const GAME = process.env.GAME ?? "abyssal-relics";
const GAME_URL = process.env.GAME_URL ?? `/builds/${GAME}`;
let failures = 0;
const pages = [];
const check = (name, ok, extra = "") => {
  if (!ok) failures++;
  console.log(ok ? "ok  " : "FAIL", name, extra);
};
const net = async (body) =>
  (await fetch(`${SUPA}/net`, { method: "POST", body: JSON.stringify(body) })).json();

(async () => {
  // Only the chosen game is listed
  await fetch(`${SUPA}/sql`, {
    method: "POST",
    body: JSON.stringify({
      sql: `with hidden as (update games set is_published = false where slug <> '${GAME}')
        insert into games (slug, title, r2_base_url, is_published) values ('${GAME}', '${GAME}', '${GAME_URL}', true)
        on conflict (slug) do update set r2_base_url = excluded.r2_base_url, is_published = true`,
    }),
  });
  const open = async (name, url) => {
    // Separate browsers, so nothing can travel through shared browser storage
    const browser = await chromium.launch({ channel: process.env.CHANNEL ?? "chrome", headless: true, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
    const context = await browser.newContext({ bypassCSP: true, viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    pages.push(page);
    page.on("pageerror", (e) => check(`${name}: no page error`, false, e.message.slice(0, 200)));
    await page.addInitScript(() => {
      window.__got = [];
      window.__unity = [];
      window.addEventListener("TailoredRealtimePartyEvent", (e) => {
        const p = e.detail.payload;
        if (p?.eventName === "check") window.__got.push(JSON.parse(p.payloadJson).n);
        else if (p?.eventName) window.__unity.push(p.eventName);
      });
      window.__say = (from, to) => {
        for (let n = from; n < to; n++) {
          window.dispatchEvent(new CustomEvent("TailoredUnityEvent", { detail: { type: "BroadcastPartyEvent", payload: { eventName: "check", data: JSON.stringify({ n }) } } }));
        }
      };
      window.addEventListener("TailoredUnityEvent", (e) => e.detail.type === "OnUnityReady" && (window.__ready = (window.__ready ?? 0) + 1));
    });
    await page.goto(url);
    await page.waitForTimeout(1500);
    return page;
  };
  const got = async (page, count) => {
    await page.waitForFunction((n) => window.__got.length >= n, count, { timeout: 20000 }).catch(() => {});
    return page.evaluate(() => window.__got);
  };
  const inOrder = (list, count) => list.length === count && list.every((n, i) => n === i);

  const host = await open("host", BASE);
  await host.locator("button", { hasText: "Host a party" }).click();
  await host.waitForURL("**/party/*");
  const guest = await open("guest", host.url());
  await host.getByText("Players (2/8)").waitFor();
  await guest.getByText("Players (2/8)").waitFor();
  check("both see each other", true);
  await guest.getByPlaceholder("Message everyone").fill("hello from far away");
  await guest.keyboard.press("Enter");
  await host.getByText("hello from far away").waitFor();
  check("chat arrives", true);

  await guest.getByRole("button", { name: "Change my name" }).click();
  await guest.getByLabel("Your name in the games").fill("Far Friend");
  await guest.getByRole("button", { name: "Save" }).click();
  await host.locator("li", { hasText: "Far Friend" }).waitFor();
  check("a new name reaches the others", true);

  await host.locator("button", { hasText: "Start for everyone" }).first().click();
  await guest.locator("canvas").waitFor();
  check("the host starts the game for the guest", true);
  await Promise.all([host, guest].map((p) => p.getByRole("button", { name: "I'm ready" }).click()));
  await Promise.all([host, guest].map((p) => p.waitForFunction(() => window.__ready, null, { timeout: 90000 })));
  await guest.waitForFunction(() => window.__unity.includes("__tp_mp_snapshot"), null, { timeout: 30000 });
  check("the guest's game receives the host's match", true);

  await net({ lose: 0.3 });
  await host.evaluate(() => window.__say(0, 40));
  await guest.evaluate(() => window.__say(0, 40));
  check("30% loss: guest gets every move in order", inOrder(await got(guest, 40), 40));
  check("30% loss: host gets every move in order", inOrder(await got(host, 40), 40));
  await net({ lose: 0 });

  const guestId = await guest.evaluate(() => {
    const cookie = decodeURIComponent(document.cookie).match(/base64-([\w-]+)/)[1];
    return JSON.parse(atob(cookie.replace(/-/g, "+").replace(/_/g, "/"))).user.id;
  });
  await net({ cutMs: 4000, user: guestId });
  await host.waitForTimeout(500);
  await host.evaluate(() => window.__say(40, 60));
  await guest.evaluate(() => window.__say(40, 45));
  await guest.waitForTimeout(1000);
  check("while offline the guest gets nothing", (await guest.evaluate(() => window.__got.length)) === 40);
  check("after coming back the guest has every move", inOrder(await got(guest, 60), 60));
  check("the host gets what the guest did offline", inOrder(await got(host, 45), 45));

  const before = await net({});
  await host.waitForTimeout(5000);
  const after = await net({});
  console.log("     messages per second with 2 players:", (after.broadcasts - before.broadcasts) / 5);

  await guest.reload();
  await guest.waitForFunction(() => window.__unity.includes("__tp_mp_snapshot"), null, { timeout: 90000 });
  check("a guest who reloads gets back into the match", (await guest.evaluate(() => window.__got.length)) === 0);

  await host.locator("button", { hasText: /Finish and see standings/ }).click();
  await guest.locator("canvas").waitFor({ state: "detached" });
  check("the podium opens for both", true);

  await Promise.all(pages.map((p) => p.context().browser().close()));
  console.log(failures ? `${failures} FAILED` : "all passed");
  process.exit(failures ? 1 : 0);
})().catch(async (e) => {
  console.error("STOPPED", e.message.slice(0, 600));
  for (const [i, p] of pages.entries()) await p.screenshot({ path: `stopped-${i}.png` }).catch(() => {});
  process.exit(1);
});
