// Plays a real build with N players, without made-up game messages. With LATE=1 someone joins late and
// someone reloads. Prints what the game says and saves pictures: look at them, it does not judge.
// "Session initialized" must appear for everyone, or each player is in a practice match alone.
// The game must be open in the stand-in database, with r2_base_url on an unpacked build (no .br).
// Same setup as passes-flow.js. Env: GAME (slug), N, LATE, TAG, BASE.
const { chromium } = require("playwright-core");
const BASE = process.env.BASE ?? "http://localhost:3068", N = +process.env.N, GAME = process.env.GAME, TAG = process.env.TAG ?? GAME;
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
  const t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(0), phase = {};
  const open = async (url, who) => {
    const p = await (await browser.newContext({ bypassCSP: true, locale: "en-US", viewport: { width: 1280, height: 900 } })).newPage();
    p.setDefaultTimeout(30000);
    p.on("pageerror", (e) => console.log(T(), who, "PAGEERROR", e.message.slice(0, 250)));
    p.on("console", (m) => { const s = m.text(); const ph = /@@ MatchPhase (.*)/.exec(s); if (ph) phase[who] = JSON.parse(ph[1]).phase; if (s.startsWith("@@") || /exception|disconnect|Session init/i.test(s) || (m.type() === "error" && !/404/.test(s))) console.log(T(), who, s.slice(0, 220).replace(/\n/g, " ")); });
    await p.addInitScript(() => addEventListener("TailoredUnityEvent", (e) => { const d = e.detail; if (!/Broadcast/.test(d.type)) console.log("@@", d.type, JSON.stringify(d.payload ?? {}).slice(0, 160)); }));
    await p.goto(url); return p;
  };
  const shots = async (k, pages) => { for (const [i, p] of pages.entries()) await p.screenshot({ path: `${TAG}-${k}-${i}.png` }); };
  const until = async (f, ms, what) => { const e = Date.now() + ms; while (!f()) { if (Date.now() > e) { console.log(T(), "TIMEOUT", what, JSON.stringify(phase)); return; } await new Promise((r) => setTimeout(r, 200)); } };
  const host = await open(`${BASE}/games/${GAME}`, "host");
  await host.getByRole("button", { name: "Host this game" }).click(); await host.waitForURL("**/party/*");
  const pages = [host]; for (let i = 1; i < N; i++) pages.push(await open(host.url(), "g" + i));
  await host.getByText(new RegExp(`Players \\(${N}/`)).waitFor();
  await host.getByRole("button", { name: "Start for everyone" }).click();
  await host.getByRole("button", { name: /ready$/ }).waitFor(); await host.waitForTimeout(1500); await shots("wait", [host]);
  for (const p of pages) await p.getByRole("button", { name: /ready$/ }).click({ timeout: 60000 });
  await until(() => pages.every((_, i) => phase[i ? "g" + i : "host"] === "tutorial"), 90000, "tutorial");
  await host.waitForTimeout(4000); await shots("tut", pages);
  const at = async (p, x, y) => { const b = await p.locator("canvas").first().boundingBox(); await p.mouse.click(b.x + b.width * x, b.y + b.height * y); };
  for (const p of pages) { await at(p, 0.94, 0.07); await p.waitForTimeout(400); }
  await until(() => phase.host === "playing", 30000, "playing"); await host.waitForTimeout(8000); await shots("play", pages);
  if (process.env.LATE) {
    const late = await open(host.url(), "late"); await late.waitForTimeout(3000); await late.getByRole("button", { name: /ready$/ }).click({ timeout: 15000 }).catch(() => console.log(T(), "late: no ready button"));
    await late.waitForTimeout(18000); await shots("late", [late, host]);
    await pages[1].reload(); await pages[1].waitForTimeout(3000); await pages[1].getByRole("button", { name: /ready$/ }).click({ timeout: 8000 }).catch(() => console.log(T(), "reload: no ready button"));
    await pages[1].waitForTimeout(18000); await shots("reload", [pages[1], host]);
  }
  console.log(T(), "phases", JSON.stringify(phase), "| chat boxes", await Promise.all(pages.map((p) => p.getByPlaceholder("Message everyone").count())), (await host.locator("main").innerText()).replace(/\n+/g, " | ").slice(0, 500));
  await browser.close();
})().catch((e) => { console.error("FAIL", e.message.slice(0, 600)); process.exit(1); });
