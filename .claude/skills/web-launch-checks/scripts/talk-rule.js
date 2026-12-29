// A game that asks for silence: the lobby reminder, the closed chat, and every way it opens again.
// The game's messages are made up here, so no Unity build is needed. Same setup as passes-flow.js.
// It changes a setting of the game in that database, so never run it twice at once.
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
  await sql("update games set needs_mute = true where slug = 'abyssal-relics'");
  const browser = await chromium.launch({ channel: process.env.CHANNEL ?? "chrome", headless: true });
  const open = async (url, locale) => {
    const context = await browser.newContext({ bypassCSP: true, locale, reducedMotion: locale === "es-AR" ? "reduce" : "no-preference", colorScheme: process.env.THEME ?? "light", viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on("pageerror", (e) => !/unreachable/.test(e.message) && check("no page error", false, e.message.slice(0, 200)));
    await page.goto(url);
    return page;
  };
  const say = (page, rule) =>
    page.evaluate((r) => window.dispatchEvent(new CustomEvent("TailoredUnityEvent", { detail: { type: "SetChatRule", payload: { rule: r } } })), rule);

  const host = await open(BASE, "en-US");
  await host.getByRole("button", { name: "Host a party" }).click();
  await host.waitForURL("**/party/*");
  const guest = await open(host.url(), "es-AR");
  await host.getByText("Players (2/8)").waitFor();
  await host.getByText("Everyone mutes their call for this one.").waitFor();
  await guest.getByText("Para este, todos silencian la llamada.").waitFor();
  check("the lobby warns before the match", true);
  const write = host.getByPlaceholder("Message everyone");
  const escribir = guest.getByPlaceholder("Mensaje para todos");
  await say(host, "muted");
  check("in the lobby no message closes the chat", (await write.count()) === 1);

  await host.getByRole("button", { name: "Start for everyone" }).click();
  await host.getByRole("button", { name: "I am muted" }).click();
  await guest.getByRole("button", { name: "Ya me silencié" }).click();
  check("the chat is open while the game waits", (await write.count()) === 1);
  await say(host, "one_word");
  await say(host, "free");
  check("unknown rules and an early free change nothing", (await write.count()) === 1 && (await host.getByText("You can talk again.").count()) === 0);

  await write.fill("half a thought");
  await host.getByRole("button", { name: "Emojis" }).click();
  const emojis = host.getByRole("dialog", { name: "Choose an emoji" });
  await emojis.waitFor();
  await say(host, "muted");
  const closed = host.getByText("Nobody can talk during a match of Abyssal Relics.");
  await closed.waitFor();
  const notice = host.getByText("No talking now.");
  check("the chat closes and the game says so", (await write.count()) === 0 && (await notice.isVisible()));
  check("emoji and GIFs close too", (await emojis.count()) === 0 && (await host.getByRole("button", { name: /^(Emojis|GIFs)$/ }).count()) === 0);
  check("each page follows its own game", (await escribir.count()) === 1);
  await say(guest, "muted");
  await guest.getByText("Durante la partida de Abyssal Relics").waitFor();
  const aviso = guest.getByText("Ahora no se habla.");
  await guest.waitForTimeout(1500);
  check("the notice stays with reduced motion", await aviso.isVisible());
  await host.evaluate(axe);
  const found = await host.evaluate(() => axe.run().then((r) => r.violations.map((v) => `${v.id} ${v.nodes[0].html.slice(0, 120)}`)));
  check("the closed chat is accessible", found.length === 0, found.join(" | "));
  await host.screenshot({ path: "talk-host.png" });
  await guest.screenshot({ path: "talk-guest.png" });

  await host.waitForTimeout(8500);
  await say(host, "muted");
  await host.waitForTimeout(300);
  check("a repeat does not warn again", !(await notice.isVisible()));
  await say(host, "free");
  await write.waitFor();
  check("free opens it, with the unsent words", (await write.inputValue()) === "half a thought" && (await host.getByText("You can talk again.").isVisible()));
  await host.keyboard.press("Escape");
  await write.press("Enter");
  await guest.getByText("half a thought").waitFor();
  check("a silent player still reads the chat", true);

  // Housemates' order: free on load, muted with repeats, free on the results, and again on Play Again
  const again = host.getByText("You can talk again.");
  const steps = [];
  for (const rule of ["free", "muted", "muted", "muted", "free", "muted", "muted", "free"]) {
    await say(host, rule);
    await host.waitForTimeout(400);
    const isClosed = (await write.count()) === 0;
    const says = (await notice.isVisible()) ? "muted" : (await again.isVisible()) ? "free" : "nothing";
    steps.push(isClosed === (rule === "muted") && says === rule);
  }
  check("the chat and the notice follow a whole session", steps.every(Boolean), steps.join());

  // Someone joins during the match, and their game says "muted" at once
  const late = await open(host.url(), "en-US");
  await late.getByRole("button", { name: "I am muted" }).waitFor();
  await say(late, "muted");
  await late.getByRole("button", { name: "I am muted" }).click();
  await late.getByText("Nobody can talk during a match of Abyssal Relics.").waitFor();
  check("a late player gets the warning and a closed chat", (await late.getByPlaceholder("Message everyone").count()) === 0);
  await say(late, "free");
  await late.getByPlaceholder("Message everyone").waitFor();
  check("and an open chat afterwards", true);
  await late.context().close();

  // The game crashes on the guest's side
  await guest.evaluate(() => setTimeout(() => { throw new WebAssembly.RuntimeError("unreachable"); }));
  await escribir.waitFor().catch(() => {});
  check("a crash opens the chat", (await escribir.count()) === 1);

  // The match ends without a last message from the game
  await Promise.all([say(host, "muted"), say(guest, "muted")]);
  await closed.waitFor();
  await host.getByRole("button", { name: "Finish and see standings" }).click();
  await write.waitFor();
  await escribir.waitFor();
  check("standings open the chat for everyone", true);
  await host.getByRole("button", { name: "Play again" }).click();
  await host.getByRole("button", { name: "I am muted" }).click();
  check("the next round starts open", (await write.count()) === 1);

  await sql("update games set needs_mute = false where slug = 'abyssal-relics'");
  await browser.close();
  console.log(failures ? `${failures} failed` : "all passed");
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error("FAIL", e.message);
  process.exit(1);
});
