// Google sign-in in a real browser, against test-supabase.mjs and its stand-in Google.
// It cannot prove the real Google and Supabase settings. Env: BASE, SUPA.
const { chromium } = require("playwright-core");
const axe = require("fs").readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

const BASE = process.env.BASE ?? "http://localhost:3068";
const SUPA = process.env.SUPA ?? "http://localhost:3056";
let failures = 0;
const check = (name, ok, extra = "") => {
  if (!ok) failures++;
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : extra);
};
const post = async (path, body) =>
  (await fetch(`${SUPA}${path}`, { method: "POST", body: JSON.stringify(body) })).json();
const idOf = async (email) =>
  (await post("/sql", { sql: `select id from auth.users where email = '${email}'` })).map((r) => r.id).join();
const run = Date.now();

(async () => {
  const browser = await chromium.launch({ channel: process.env.CHANNEL ?? "chrome", headless: true });
  const open = async (path = "/account", options = {}) => {
    // The site only allows https connections; the stand-in uses http
    const context = await browser.newContext({ bypassCSP: true, locale: "en-US", ...options });
    const page = await context.newPage();
    page.on("pageerror", (e) => check("no page error", false, e.message));
    await page.goto(BASE + path);
    await page.getByLabel(/^(Email|Correo)$/).waitFor();
    return page;
  };
  const button = (page) => page.getByRole("button", { name: "Continue with Google" });
  const guestName = (page) => page.locator("h1").innerText();
  const signedIn = (page, email) => page.getByText(`Signed in as ${email}`).waitFor({ timeout: 15000 });
  const a11y = async (page, name) => {
    await page.evaluate(axe);
    const found = await page.evaluate(() => axe.run().then((r) => r.violations.map((v) => `${v.id} ${v.nodes[0].html.slice(0, 80)}`)));
    check(`${name}: accessibility`, found.length === 0, found.join(" | "));
    await page.screenshot({ path: `google-${name.replace(/\W/g, "-")}.png`, fullPage: true });
  };

  // A new person: the guest becomes the account
  const first = `new${run}@example.com`;
  await post("/google", { email: first, on: true, cancel: false });
  const guest = await open();
  await button(guest).waitFor();
  await a11y(guest, "sign-in card");
  const name = await guestName(guest);
  await button(guest).click();
  await signedIn(guest, first);
  check("a guest keeps their name", (await guestName(guest)) === name);
  check("returns to the page it started from", new URL(guest.url()).pathname + new URL(guest.url()).search === "/account", guest.url());
  await guest.reload();
  await signedIn(guest, first);
  check("still signed in after a reload", true);
  const firstId = await idOf(first);
  const profile = await post("/sql", { sql: `select is_anonymous, username from profiles where id = '${firstId}'` });
  check("the profile is no longer a guest", profile[0]?.is_anonymous === false && profile[0].username === name, JSON.stringify(profile));

  // Another device: the same Google account opens the same account
  const second = await open();
  await button(second).click();
  await signedIn(second, first);
  check("a second device opens the same account", (await guestName(second)) === name && (await idOf(first)) === firstId);

  // An account made with an email code, then Google with the same address
  const mail = `mail${run}@example.com`;
  const byEmail = await open();
  const emailName = await guestName(byEmail);
  await byEmail.getByLabel("Email", { exact: true }).fill(mail);
  await byEmail.getByRole("button", { name: "Send me a code" }).click();
  await byEmail.getByLabel("Code from the email").waitFor();
  check("no Google button while waiting for a code", (await button(byEmail).count()) === 0);
  await byEmail.getByLabel("Code from the email").fill("123456");
  await byEmail.getByRole("button", { name: "Sign in", exact: true }).click();
  await signedIn(byEmail, mail);
  const mailId = await idOf(mail);
  await post("/google", { email: mail });
  const joined = await open();
  await button(joined).click();
  await signedIn(joined, mail);
  check("Google opens the email account with the same address", (await guestName(joined)) === emailName && (await idOf(mail)) === mailId);

  // From the passes page, with an address that has a query
  await post("/google", { email: `pass${run}@example.com` });
  const buyer = await open("/passes?party=ABC123");
  await button(buyer).click();
  await buyer.waitForURL("**/passes?party=ABC123");
  await buyer.getByLabel("Email", { exact: true }).waitFor({ state: "detached" });
  check("returns to the passes page signed in", true);

  // Cancel at Google, a broken return and a settings error
  await post("/google", { cancel: true });
  const shy = await open();
  const shyName = await guestName(shy);
  await button(shy).click();
  await shy.waitForURL("**/account");
  await button(shy).waitFor();
  check("cancel returns to the page as the same guest", (await guestName(shy)) === shyName);
  await post("/google", { cancel: false });
  for (const query of ["", "?code=stolen", "?error=server_error&error_code=unexpected_failure", "?error=invalid_request&error_code=email_exists"]) {
    await shy.goto(`${BASE}/auth/callback${query}`);
    await shy.getByRole("heading", { name: "Google sign-in did not work" }).waitFor({ timeout: 15000 });
    check(`bad return "${query}" says so and does not loop`, new URL(shy.url()).pathname === "/auth/callback");
  }
  await a11y(shy, "failed return");
  await shy.getByRole("link", { name: "Back to sign in" }).click();
  await button(shy).waitFor();
  check("the guest is unchanged after bad returns", (await guestName(shy)) === shyName);
  await shy.route("**/user/identities/authorize**", (route) =>
    route.fulfill({ status: 404, json: { error_code: "manual_linking_disabled", msg: "off" }, headers: { "access-control-allow-origin": "*" } })
  );
  await button(shy).click();
  await shy.getByText("We could not open Google").waitFor();
  check("a refused start is explained and can be retried", await button(shy).isEnabled());

  const phone = await open("/account", { locale: "es-AR", viewport: { width: 740, height: 360 } });
  await phone.getByRole("button", { name: "Continuar con Google" }).waitFor();
  await a11y(phone, "Spanish phone");

  await post("/google", { on: false });
  const off = await open();
  await off.waitForTimeout(1000);
  check("no button while Google is off", (await button(off).count()) === 0);
  await post("/google", { on: true, email: "google@example.com" });

  await browser.close();
  console.log(failures ? `${failures} FAILED` : "all passed");
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error("FAIL", e.message);
  process.exit(1);
});
