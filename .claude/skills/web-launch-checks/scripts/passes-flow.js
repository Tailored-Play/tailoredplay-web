// Sign-in, promo code, payment, refund and the admin page in a real browser.
// Needs test-supabase.mjs, and a site built and started against it with
// fake-mercadopago.cjs preloaded. Env: BASE, SUPA, WEBHOOK_SECRET.
const { chromium } = require("playwright-core");
const axe = require("fs").readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const crypto = require("crypto");

const BASE = process.env.BASE ?? "http://localhost:3068";
const SUPA = process.env.SUPA ?? "http://localhost:3056";
let failures = 0;
const pages = [];
const check = (name, ok, extra = "") => {
  if (!ok) failures++;
  console.log(ok ? "ok  " : "FAIL", name, extra);
};
const sql = async (statement) => {
  const response = await fetch(`${SUPA}/sql`, {
    method: "POST",
    body: JSON.stringify({ sql: statement }),
  });
  return response.json();
};
const webhook = async (id, secret = process.env.WEBHOOK_SECRET) => {
  const ts = Date.now();
  const v1 = crypto
    .createHmac("sha256", secret)
    .update(`id:${id};request-id:r1;ts:${ts};`)
    .digest("hex");
  const response = await fetch(
    `${BASE}/api/webhooks/mercadopago?data.id=${encodeURIComponent(id)}&type=order`,
    {
      method: "POST",
      headers: { "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": "r1" },
      body: "{}",
    }
  );
  return `${response.status} ${(await response.json()).outcome ?? ""}`.trim();
};

(async () => {
  const browser = await chromium.launch({ channel: process.env.CHANNEL ?? "chrome", headless: true });
  const open = async () => {
    // The site only allows https connections; the stand-in uses http
    const context = await browser.newContext({ bypassCSP: true, viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    pages.push(page);
    page.on("pageerror", (e) => check("no page error", false, e.message));
    await page.goto(BASE);
    await page.locator("header button").last().waitFor();
    await page.waitForTimeout(1000);
    return page;
  };
  const a11y = async (page, name) => {
    await page.evaluate(axe);
    const found = await page.evaluate(() =>
      axe.run().then((r) => r.violations.map((v) => `${v.id} ${v.nodes[0].html.slice(0, 80)}`))
    );
    check(`${name}: accessibility`, found.length === 0, found.join(" | "));
  };
  const signIn = async (page, email) => {
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByRole("button", { name: "Send me a code" }).click();
    await page.getByLabel("Code from the email").fill("123456");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
  };

  // Admin: sign in, then create codes
  const admin = await open();
  await admin.locator("header button").last().click();
  await signIn(admin, "admin@example.com");
  await admin.getByText("Signed in as").waitFor();
  check("sign-in by email code", true);
  await sql("update profiles set role = 'admin' where id = (select id from auth.users where email = 'admin@example.com')");
  await sql("update monetization_settings set ads_enabled_globally = true, plan_party_pass_enabled = true, plan_pro_monthly_enabled = true");
  await admin.goto(`${BASE}/admin`);
  await admin.getByRole("button", { name: /Host Passes/ }).click();
  for (const [code, percent, plan] of [["HALF", "50", ""], ["FREEDAY", "100", "party_pass_24h"]]) {
    await admin.getByLabel("Code", { exact: false }).first().fill(code);
    await admin.getByLabel(/Discount in % \(/).fill(percent);
    await admin.locator("form select").first().selectOption(plan);
    await admin.getByRole("button", { name: "Create code" }).click();
    await admin.getByText(`Code ${code} is ready.`).waitFor();
  }
  check("admin creates codes", (await sql("select * from promo_codes")).length === 2);

  // Buyer: must sign in, uses a free code, then pays with a discount
  const buyer = await open();
  await buyer.getByRole("button", { name: "See passes" }).click();
  check("a guest cannot pay", (await buyer.getByRole("button", { name: "Pay with Mercado Pago" }).count()) === 0);
  await a11y(buyer, "passes window");
  await signIn(buyer, "buyer@example.com");
  const pay = buyer.getByRole("button", { name: "Pay with Mercado Pago" });
  await pay.waitFor();
  const applyCode = async (code) => {
    await buyer.getByLabel("Promo code").fill(code);
    await buyer.getByRole("button", { name: "Apply" }).click();
  };
  await applyCode("nope");
  await buyer.getByText("We don't know this code").waitFor();
  check("a wrong code blocks the button", await pay.isDisabled());
  await applyCode("freeday");
  await buyer.getByRole("button", { name: "Get it free" }).click();
  await buyer.getByText("Your pass is active").first().waitFor();
  check("a free code gives the pass", true);
  await buyer.getByRole("button", { name: "Done" }).click();

  await buyer.reload();
  await buyer.getByRole("button", { name: /See passes/i }).click();
  await applyCode("half");
  await buyer.getByText("50% off").waitFor();
  await buyer.route("https://mp.invalid/**", (r) => r.fulfill({ body: "checkout" }));
  await pay.click();
  await buyer.waitForURL("https://mp.invalid/**");
  const mpId = buyer.url().split("/").pop();
  const [order] = await sql("select * from pass_orders where status = 'pending'");
  check("the discounted price is charged", Number(order.amount_ars) === 4950, order.amount_ars);

  const days = async () =>
    Math.round((await sql("select extract(epoch from ad_free_until - now()) / 86400 d from profiles p join auth.users u on u.id = p.id where u.email = 'buyer@example.com'"))[0].d);
  check("no pass before payment", (await days()) === 1);
  check("a forged message is refused", (await webhook(`${mpId}~paid`, "wrong")) === "401");
  check("a wrong amount gives nothing", (await webhook(`${mpId}~cheap`)) === "200 mismatch" && (await days()) === 1);
  check("payment gives the pass", (await webhook(`${mpId}~paid`)) === "200 paid" && (await days()) === 2);
  await webhook(`${mpId}~paid`);
  check("a repeated message changes nothing", (await days()) === 2);
  await buyer.goto(`${BASE}/?pass=paid`);
  await buyer.getByText("Your pass is active. Have fun!").waitFor();
  check("a refund removes only that part", (await webhook(`${mpId}~refunded`)) === "200 refunded" && (await days()) === 1);

  // Admin: chosen people
  await admin.reload();
  await admin.getByRole("button", { name: /Host Passes/ }).click();
  await admin.getByLabel("Search by email or name").fill("buyer@");
  const row = admin.locator("li", { hasText: "buyer@example.com" });
  await admin.waitForTimeout(800);
  await row.getByLabel(/Discount in percent/).fill("30");
  await row.getByRole("button", { name: "Set % off" }).click();
  await admin.getByText("Discount for buyer@example.com: 30%.").waitFor();
  await row.getByRole("button", { name: "Give free" }).click();
  await admin.getByText("got a free pass").waitFor();
  check("admin gives a pass and a discount", (await days()) === 31 && (await sql("select * from user_discounts"))[0].percent_off === 30);
  await a11y(admin, "admin passes page");
  await admin.screenshot({ path: "admin-passes.png", fullPage: true });

  // Same account on another device
  const second = await open();
  await second.locator("header button").last().click();
  await signIn(second, "buyer@example.com");
  await second.getByText("Signed in as").waitFor();
  await second.getByRole("button", { name: "Close" }).first().click();
  await second.getByRole("button", { name: "Your pass is active. See passes" }).click();
  await second.getByText("30% off").waitFor();
  check("pass and discount follow the account", true);
  await second.screenshot({ path: "passes-window.png" });

  await browser.close();
  console.log(failures ? `${failures} FAILED` : "all passed");
  process.exit(failures ? 1 : 0);
})().catch(async (e) => {
  console.error("STOPPED", e.message.slice(0, 600));
  for (const [i, p] of pages.entries()) await p.screenshot({ path: `stopped-${i}.png` });
  process.exit(1);
});
