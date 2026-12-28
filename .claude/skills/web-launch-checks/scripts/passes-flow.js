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
    .update(`id:${id.toLowerCase()};request-id:r1;ts:${ts};`)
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
    const context = await browser.newContext({ bypassCSP: true, colorScheme: process.env.THEME ?? "light", viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    pages.push(page);
    page.on("pageerror", (e) => check("no page error", false, e.message));
    await page.goto(BASE);
    await page.locator("header a[href='/account']").waitFor();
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
  await admin.goto(`${BASE}/account`);
  await signIn(admin, "admin@example.com");
  await admin.getByText("Signed in as").waitFor();
  check("sign-in by email code", true);
  await sql("update profiles set role = 'admin' where id = (select id from auth.users where email = 'admin@example.com')");
  await sql("update monetization_settings set ads_enabled_globally = true, plan_party_pass_enabled = true, plan_pro_monthly_enabled = true");
  await admin.goto(`${BASE}/admin`);
  await admin.getByRole("button", { name: "Codes and people" }).click();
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
  await buyer.goto(`${BASE}/passes`);
  await buyer.getByRole("heading", { name: "Sign in", exact: true }).waitFor();
  check("a guest cannot pay", (await buyer.getByRole("button", { name: "Pay with Mercado Pago" }).count()) === 0);
  await a11y(buyer, "passes page");
  await signIn(buyer, "buyer@example.com");
  const pay = buyer.getByRole("button", { name: "Pay with Mercado Pago" });
  await pay.waitFor();
  check("the refund rule is next to the pay button", await buyer.getByText(/a started pass counts as used and cannot be refunded/i).isVisible());
  const applyCode = async (code) => {
    await buyer.getByLabel("Promo code").fill(code);
    await buyer.getByRole("button", { name: "Apply" }).click();
  };
  const startPass = async () => {
    await buyer.getByRole("button", { name: "Start pass" }).first().click();
    await buyer.getByRole("button", { name: "Yes, start it" }).click();
    await buyer.getByText("Your pass is active. Have fun!").waitFor();
  };
  const days = async () =>
    Math.round((await sql("select extract(epoch from ad_free_until - now()) / 86400 d from profiles p join auth.users u on u.id = p.id where u.email = 'buyer@example.com'"))[0].d ?? 0);

  await applyCode("nope");
  await buyer.getByText("We don't know this code").waitFor();
  check("a wrong code blocks the button", await pay.isDisabled());
  await applyCode("freeday");
  await buyer.getByRole("button", { name: "Get it free" }).click();
  await buyer.getByRole("button", { name: "Start pass" }).waitFor();
  check("a free code gives a pass that waits", (await days()) === 0);
  check("a free pass offers no refund", (await buyer.getByRole("button", { name: /Return it/ }).count()) === 0);
  await startPass();
  check("starting it makes it count", (await days()) === 1);

  // Pays once and returns the pass, pays again and starts it
  const buy = async () => {
    await buyer.goto(`${BASE}/passes`);
    await pay.waitFor();
    await applyCode("half");
    await buyer.getByText(/50% off/).waitFor();
    await buyer.route("https://mp.invalid/**", (r) => r.fulfill({ body: "checkout" }));
    await pay.click();
    await buyer.waitForURL("https://mp.invalid/**");
    return buyer.url().split("/").pop();
  };
  const first = await buy();
  const [order] = await sql("select * from pass_orders where status = 'pending'");
  check("the discounted price is charged", Number(order.amount_ars) === 4950, order.amount_ars);
  check("a forged message is refused", (await webhook(`${first}~paid`, "wrong")) === "401");
  const status = async () => (await sql(`select status from pass_orders where id = '${order.id}'`))[0].status;
  check("a wrong amount gives nothing", (await webhook(`${first}~cheap`)) === "200 mismatch" && (await status()) === "pending");
  check("payment gives a pass that waits", (await webhook(`${first}~paid`)) === "200 paid" && (await status()) === "paid" && (await days()) === 1);
  await webhook(`${first}~paid`);
  await buyer.goto(`${BASE}/account?pass=paid`);
  await buyer.getByText("Your pass is ready.").waitFor();
  check("a repeated message changes nothing", (await buyer.getByRole("button", { name: "Start pass" }).count()) === 1);
  await a11y(buyer, "account page");
  await buyer.getByRole("button", { name: /Return it/ }).click();
  await buyer.getByRole("button", { name: "Yes, return it" }).click();
  await buyer.getByText(/Your request code is TP-/).waitFor();
  check("returning a waiting pass takes it away and gives a code", (await status()) === "refund_requested" && (await buyer.getByRole("button", { name: "Start pass" }).count()) === 0);

  // Without an account, through the button in the footer
  const visitor = await open();
  await visitor.getByRole("link", { name: "Botón de arrepentimiento" }).click();
  await visitor.getByLabel("The email you bought with").fill("someone@example.com");
  await visitor.getByRole("button", { name: "Cancel my purchase" }).click();
  await visitor.getByText(/TP-[A-Z0-9]{8}/).waitFor();
  check("anyone can cancel without an account and gets a code", true);
  await a11y(visitor, "cancellation page");

  // Admin returns the money
  admin.on("dialog", (d) => d.accept("Answered"));
  await admin.reload();
  await admin.getByRole("button", { name: "Purchases and refunds" }).click();
  await admin.getByText("buyer@example.com").first().waitFor();
  await a11y(admin, "admin purchases");
  await admin.screenshot({ path: "admin-orders.png", fullPage: true });
  await admin.getByRole("button", { name: /^Refund \$/ }).click();
  await admin.getByText("Refunded buyer@example.com.").waitFor();
  check("the admin refunds and the request closes", (await status()) === "refunded" && (await sql("select * from cancellation_requests where status = 'new'")).length === 1);
  await admin.getByRole("button", { name: "Mark as done" }).click();
  await admin.getByText("Nothing to answer.").waitFor();
  check("the admin closes a request", true);
  const stolen = await buyer.evaluate((id) => fetch("/api/admin/refund", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId: id }) }).then((r) => r.status), order.id);
  check("a buyer cannot refund on their own", stolen === 403, stolen);

  await sql("update pass_orders set promo_code_id = null where true");
  const second = await buy();
  await webhook(`${second}~paid`);
  await buyer.goto(`${BASE}/account`);
  await startPass();
  check("the bought pass adds its time", (await days()) === 2);
  check("a started pass offers no refund", (await buyer.getByRole("button", { name: /Return it/ }).count()) === 0);
  check("a refund in Mercado Pago removes only that part", (await webhook(`${second}~refunded`)) === "200 refunded" && (await days()) === 1);

  // Admin: chosen people
  await admin.getByRole("button", { name: "Codes and people" }).click();
  await admin.getByLabel("Search by email or name").fill("buyer@");
  const row = admin.locator("li", { hasText: "buyer@example.com" });
  await admin.waitForTimeout(800);
  await row.getByLabel(/Discount in percent/).fill("30");
  await row.getByRole("button", { name: "Set % off" }).click();
  await admin.getByText("Discount for buyer@example.com: 30%.").waitFor();
  await row.getByRole("button", { name: "Give free" }).click();
  await admin.getByText("got a free pass").waitFor();
  check("admin gives a pass and a discount", (await days()) === 31 && (await sql("select * from user_discounts"))[0].percent_off === 30);
  await a11y(admin, "admin codes and people");
  await admin.screenshot({ path: "admin-passes.png", fullPage: true });
  for (const tab of ["Games", "Prices and ads", "Parties"]) {
    await admin.getByRole("button", { name: tab, exact: true }).click();
    await admin.waitForTimeout(600);
    await a11y(admin, `admin ${tab}`);
    await admin.screenshot({ path: `admin-${tab.split(" ")[0].toLowerCase()}.png`, fullPage: true });
  }

  // Same account on another device
  const other = await open();
  await other.goto(`${BASE}/account`);
  await signIn(other, "buyer@example.com");
  await other.getByText(/Your pass is active until/).waitFor();
  await other.screenshot({ path: "account.png", fullPage: true });
  await other.goto(`${BASE}/passes`);
  await other.getByText(/30% off/).waitFor();
  check("pass and discount follow the account", true);
  await other.screenshot({ path: "passes.png", fullPage: true });

  await browser.close();
  console.log(failures ? `${failures} FAILED` : "all passed");
  process.exit(failures ? 1 : 0);
})().catch(async (e) => {
  console.error("STOPPED", e.message.slice(0, 600));
  for (const [i, p] of pages.entries()) await p.screenshot({ path: `stopped-${i}.png` });
  process.exit(1);
});
