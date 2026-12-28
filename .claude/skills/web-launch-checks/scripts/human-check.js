// The bot check (Cloudflare Turnstile) in a real browser, against test-supabase.mjs.
// Uses Cloudflare's real script with its published test keys, and the site's own CSP.
// It cannot prove the real keys or the switch in Supabase. Env: BASE, SUPA.
const { chromium } = require("playwright-core");
const axe = require("fs").readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

const BASE = process.env.BASE ?? "http://localhost:3068";
const SUPA = process.env.SUPA ?? "http://localhost:3056";
const PASS = "1x00000000000000000000BB";
const BLOCK = "2x00000000000000000000BB";
const CLICK = "3x00000000000000000000FF";
let failures = 0;
const check = (name, ok, extra = "") => {
  if (!ok) failures++;
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : extra);
};
const post = async (path, body = {}) =>
  (await fetch(`${SUPA}${path}`, { method: "POST", body: JSON.stringify(body) })).json();

(async () => {
  const browser = await chromium.launch({
    channel: process.env.CHANNEL ?? "chrome",
    headless: true,
    // Chrome no longer sees a page changed by the test as local, and would block the stand-in
    args: ["--disable-features=LocalNetworkAccessChecks"],
  });
  const open = async (key, { path = "/account", block, ...options } = {}) => {
    const context = await browser.newContext({ locale: "en-US", ...options });
    // The stand-in uses http, which the site's rules refuse. Everything else stays as sent.
    await context.route(`${BASE}/**`, async (route) => {
      if (route.request().resourceType() !== "document") return route.continue();
      const response = await route.fetch();
      const headers = response.headers();
      headers["content-security-policy"] = headers["content-security-policy"].replace("connect-src", `connect-src ${SUPA} ws://localhost:3056`);
      await route.fulfill({ response, headers });
    });
    // Adds to Cloudflare's own script: chooses the test key, and makes each test token
    // different, as real ones are
    await context.route("https://challenges.cloudflare.com/turnstile/v0/api.js**", async (route) => {
      if (block) return route.abort();
      const response = await route.fetch();
      const body = `${await response.text()};
        window.testKey = ${JSON.stringify(key)};
        const render = window.turnstile.render;
        window.turnstile = { ...window.turnstile, render: (box, options) => render(box, { ...options,
          sitekey: window.testKey, callback: (token) => options.callback(token + crypto.randomUUID()) }) };`;
      await route.fulfill({ response, body });
    });
    const page = await context.newPage();
    page.refused = [];
    page.on("console", (m) => /Content Security Policy/.test(m.text()) && page.refused.push(m.text()));
    page.on("pageerror", (e) => check("no page error", false, e.message));
    await page.goto(BASE + path);
    return page;
  };
  const name = (page) => page.locator("h1").innerText();
  const ready = (page) => page.getByLabel(/^(Email|Correo)$/).waitFor({ timeout: 30000 });
  const failed = (page) => page.getByText(/We could not connect you|No pudimos conectarte/);
  const a11y = async (page, label) => {
    await page.evaluate(axe);
    const found = await page.evaluate(() => axe.run({ exclude: [["iframe"]] }).then((r) => r.violations.map((v) => `${v.id} ${v.nodes[0].html.slice(0, 80)}`)));
    check(`${label}: accessibility`, found.length === 0, found.join(" | "));
    await page.screenshot({ path: `human-${label.replace(/\W/g, "-")}.png` });
  };

  await post("/captcha", { on: true });

  // A normal visitor sees nothing
  const guest = await open(PASS);
  await ready(guest);
  check("a guest enters without seeing the check", (await guest.getByText("One quick check").count()) === 0);
  check("the page rules allow the check", !guest.refused.some((m) => m.includes("cloudflare")), guest.refused.join(" | ").slice(0, 300));
  const guestName = await name(guest);
  await guest.reload();
  await ready(guest);
  const log = await post("/captcha-log");
  check("a reload keeps the guest and asks for nothing new", (await name(guest)) === guestName && log.length === 1, JSON.stringify(log));

  // Email codes, first as a new address and then from another device
  const email = `person${Date.now()}@example.com`;
  const signIn = async (page) => {
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByRole("button", { name: "Send me a code" }).click();
    await page.getByLabel("Code from the email").fill("123456", { timeout: 30000 });
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByText(`Signed in as ${email}`).waitFor();
  };
  await signIn(guest);
  const other = await open(PASS);
  await ready(other);
  await signIn(other);
  const all = await post("/captcha-log");
  check("a known address signs in on another device with its own new token",
    all.map((l) => l.path).join() === "/signup,/signup,/otp" && new Set(all.map((l) => l.token)).size === 3, JSON.stringify(all.map((l) => l.path)));
  await other.getByRole("button", { name: "Sign out" }).click();
  await ready(other);
  check("signing out makes a new guest", (await name(other)) !== guestName);

  // Refused by Cloudflare, then allowed
  const refused = await open(BLOCK, { colorScheme: "dark" });
  await failed(refused).waitFor({ timeout: 45000 });
  await a11y(refused, "refused");
  await refused.evaluate((key) => { window.testKey = key; }, PASS);
  await refused.getByRole("button", { name: "Try again" }).click();
  await ready(refused);
  check("trying again works and the message goes away", (await failed(refused).count()) === 0);

  // An ad blocker or a company network stops Cloudflare
  const blocked = await open(PASS, { block: true, path: "/", locale: "es-AR", viewport: { width: 740, height: 360 } });
  await failed(blocked).waitFor({ timeout: 30000 });
  await a11y(blocked, "blocked phone");

  // The few who must click
  const click = await open(CLICK);
  await click.getByText("One quick check that you are a person").waitFor({ timeout: 30000 });
  await click.waitForTimeout(2500);
  await a11y(click, "click");
  const area = await click.locator("div:has(> [role=status]) > div").last().boundingBox();
  check("the box has room to be clicked", area && area.width >= 290 && area.height >= 60, JSON.stringify(area));

  // Supabase refuses although Cloudflare said yes
  await click.context().close();
  const strict = await open(PASS);
  await ready(strict);
  await strict.context().route(`${SUPA}/auth/v1/otp**`, (route) =>
    route.fulfill({ status: 400, json: { error_code: "captcha_failed", msg: "no" }, headers: { "access-control-allow-origin": "*" } }));
  await strict.getByLabel("Email", { exact: true }).fill(email);
  await strict.getByRole("button", { name: "Send me a code" }).click();
  await strict.getByText("We could not send the code").waitFor({ timeout: 30000 });
  check("a refused code is explained", await strict.getByRole("button", { name: "Send me a code" }).isEnabled());

  await post("/captcha", { on: false });
  await browser.close();
  console.log(failures ? `${failures} FAILED` : "all passed");
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error("FAIL", e.message);
  process.exit(1);
});
