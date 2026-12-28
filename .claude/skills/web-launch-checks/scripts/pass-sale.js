// Sales of passes: price, discount and days, codes that stack, the shop, and what is charged.
// Same setup as passes-flow.js, and runs after it, never before. Env: BASE, SUPA, THEME.
const { chromium } = require("playwright-core");
const axe = require("fs").readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const BASE = process.env.BASE ?? "http://localhost:3068";
const SUPA = process.env.SUPA ?? "http://localhost:3056";
let failures = 0;
const check = (name, ok, extra = "") => {
  if (!ok) failures++;
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : extra);
};
const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
const dayFromNow = (n) => new Date(Date.parse(`${today}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const longDate = (d, locale) =>
  new Date(`${d}T12:00:00`).toLocaleDateString(locale === "es-AR" ? "es-AR" : "en-GB", { day: "numeric", month: "long", year: "numeric" });
const sql = async (statement) =>
  (await fetch(`${SUPA}/sql`, { method: "POST", body: JSON.stringify({ sql: statement }) })).json();

(async () => {
  const browser = await chromium.launch({ channel: process.env.CHANNEL ?? "chrome", headless: true });
  const open = async (email, locale = "en-US") => {
    const context = await browser.newContext({ bypassCSP: true, locale, colorScheme: process.env.THEME ?? "light", viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => check("no page error", false, e.message));
    await page.goto(`${BASE}/account`);
    await page.getByLabel(/^(Email|Correo)$/).fill(email);
    await page.getByRole("button", { name: /Send me a code|Enviarme un código/ }).click();
    await page.getByLabel(/Code from the email|Código del correo/).fill("123456");
    await page.getByRole("button", { name: /^(Sign in|Entrar)$/ }).click();
    await page.getByText(/Signed in as|Entraste como/).waitFor();
    return page;
  };
  const a11y = async (page, name) => {
    await page.evaluate(axe);
    const found = await page.evaluate(() => axe.run().then((r) => r.violations.map((v) => `${v.id} ${v.nodes[0].html.slice(0, 90)}`)));
    check(`${name}: accessibility`, found.length === 0, found.join(" | "));
  };
  const settings = async () => (await sql("select * from monetization_settings"))[0];

  await sql("update monetization_settings set plan_party_pass_enabled = false, plan_pro_monthly_enabled = false, plan_lifetime_enabled = false, party_pass_sale_price_ars = null, pro_monthly_sale_price_ars = null, lifetime_sale_price_ars = null, party_pass_sale_shows_percent = true, party_pass_price_ars = 9900, pro_monthly_price_ars = 29000");
  await sql("insert into promo_codes (code, percent_off) values ('SALE10', 10), ('SALE60', 60) on conflict do nothing");
  await sql("delete from promo_codes where code = 'STACK20'");
  const admin = await open("sale-admin@example.com");
  await sql("update profiles set role = 'admin' where id = (select id from auth.users where email = 'sale-admin@example.com')");
  const openSettings = async () => {
    await admin.goto(`${BASE}/admin`);
    await admin.getByRole("button", { name: "Prices and ads" }).click();
  };
  await openSettings();
  const day = admin.getByRole("region", { name: "24-Hour Party Pass" });
  const month = admin.getByRole("region", { name: "30-Day Host Pass" });
  const save = admin.getByRole("button", { name: "Save passes" });
  const saved = admin.getByText("Saved.", { exact: true });

  check("the sale fields wait for the sale", (await day.getByLabel("Sale price in ARS").count()) === 0);
  await day.getByLabel("Available to buy").check();
  await month.getByLabel("Available to buy").check();
  await day.getByLabel("On sale", { exact: true }).check();
  check("a sale starts at 20%", (await day.getByLabel("Sale price in ARS").inputValue()) === "7920");
  await day.getByLabel("Sale discount in %").fill("33");
  check("the discount sets the price", (await day.getByLabel("Sale price in ARS").inputValue()) === "6633" && (await day.getByLabel("Sale discount in %").inputValue()) === "33");
  await day.getByLabel("Sale price in ARS").fill("4950");
  check("the price sets the discount", (await day.getByLabel("Sale discount in %").inputValue()) === "50");
  await day.getByLabel("Sale price in ARS").fill("9900");
  await save.click();
  await admin.waitForTimeout(600);
  check("a sale price that is not lower is refused", (await saved.count()) === 0 && (await settings()).party_pass_sale_price_ars === null);
  await day.getByLabel("Sale discount in %").fill("25");
  await save.click();
  await admin.waitForTimeout(600);
  check("a sale without a last day is refused", (await saved.count()) === 0);
  check("the first day is today", (await day.getByLabel("First day").inputValue()) === today);
  await day.getByLabel("Last day").fill(dayFromNow(-1));
  await save.click();
  await admin.waitForTimeout(600);
  check("a last day before the first is refused", (await saved.count()) === 0);
  await day.getByLabel("Last day").fill(dayFromNow(6));
  await day.getByText("This sale runs today.").waitFor();
  await save.click();
  await saved.waitFor();
  check("the sale is saved", Number((await settings()).party_pass_sale_price_ars) === 7425);
  await a11y(admin, "admin prices");
  await day.scrollIntoViewIfNeeded();
  await day.screenshot({ path: "sale-admin.png" });

  await admin.getByRole("button", { name: "Codes and people" }).click();
  await admin.getByLabel("Code", { exact: false }).first().fill("stack20");
  await admin.getByLabel(/Discount in % \(/).fill("20");
  await admin.getByLabel("Also works on top of a sale price").check();
  await admin.getByRole("button", { name: "Create code" }).click();
  await admin.getByText("Code STACK20 is ready.").waitFor();
  const row = admin.locator("li", { hasText: "SALE10" });
  await row.getByRole("button", { name: "Stack with sales" }).click();
  await row.getByText("on top of sales").waitFor();
  await row.getByRole("button", { name: "Stop stacking with sales" }).click();
  await row.getByRole("button", { name: "Stack with sales" }).waitFor();
  const stacks = await sql("select code, stacks_with_sale s from promo_codes where code in ('SALE10', 'STACK20') order by 1");
  check("each code says if it stacks", !stacks[0].s && stacks[1].s, JSON.stringify(stacks));
  await a11y(admin, "admin codes");
  await admin.screenshot({ path: "sale-codes.png" });

  await Promise.all([["en-US", "buyer"], ["es-AR", "comprador"]].map(async ([locale, name]) => {
    const t = (en, es) => (locale === "es-AR" ? es : en);
    const buyer = await open(`sale-${name}@example.com`, locale);
    await buyer.goto(`${BASE}/passes`);
    const card = buyer.getByRole("button", { name: /24/ }).first();
    await buyer.getByRole("button", { name: t("Pay with Mercado Pago", "Pagar con Mercado Pago") }).waitFor();
    await card.getByText(t("On sale", "Oferta"), { exact: true }).waitFor();
    const shows = async (...texts) => {
      const text = await card.innerText();
      return texts.every((x) => text.includes(x)) || console.log(text) === 0;
    };
    check(`${name}: the shop shows both prices`, await shows("9.900", "7.425", "25%"));
    check(`${name}: the shop shows both days`, await shows(longDate(today, locale), longDate(dayFromNow(6), locale)));
    check(`${name}: the other pass has no sale`, (await buyer.getByText(t("On sale", "Oferta"), { exact: true }).count()) === 1);
    const month = buyer.getByRole("button", { name: /30/ }).first();
    await month.click();
    check(`${name}: the sale stays visible on a pass that is not chosen`, await shows("7.425", "25%"));
    await card.click();
    const apply = async (code) => {
      await buyer.getByLabel(t("Promo code", "Código promocional")).fill(code);
      await buyer.getByRole("button", { name: t("Apply", "Aplicar") }).click();
    };
    await apply("sale10");
    await buyer.getByText(t("the code stays unused", "el código queda sin usar")).waitFor();
    check(`${name}: a worse code keeps the sale price`, await shows("7.425"));
    await a11y(buyer, `${name} shop`);
    await buyer.screenshot({ path: `sale-shop-${name}.png` });
    await apply("stack20");
    await card.getByText("40%").waitFor();
    check(`${name}: a stacking code lowers the sale price`, await shows("9.900", "5.940", t("On sale", "Oferta")));
    await apply("sale60");
    await card.getByText("60%").waitFor();
    check(`${name}: a better code wins over the sale`, await shows("3.960"));
    check(`${name}: a code that applies is not called unused`, (await buyer.getByText(t("the code stays unused", "el código queda sin usar")).count()) === 0);
    check(`${name}: and it is no longer called a sale`, (await card.getByText(t("On sale", "Oferta"), { exact: true }).count()) === 0);
    await buyer.reload();
    await card.getByText("25%").waitFor();
    await buyer.route("https://mp.invalid/**", (r) => r.fulfill({ body: "checkout" }));
    await buyer.getByRole("button", { name: t("Pay with Mercado Pago", "Pagar con Mercado Pago") }).click();
    await buyer.waitForURL("https://mp.invalid/**");
    const [order] = await sql(`select * from pass_orders where user_id = (select id from auth.users where email = 'sale-${name}@example.com')`);
    check(`${name}: the sale price is charged`, Number(order.amount_ars) === 7425 && Number(order.list_price_ars) === 9900, JSON.stringify(order));
  }));

  // The percentage hides, and only the percentage
  await openSettings();
  await day.getByLabel("Show the discount percentage in the shop").uncheck();
  await save.click();
  await saved.waitFor();
  const visitor = await open("sale-visitor@example.com");
  await visitor.goto(`${BASE}/passes`);
  const visitorCard = visitor.getByRole("button", { name: /24/ }).first();
  await visitorCard.getByText("On sale").waitFor();
  await visitor.waitForTimeout(800);
  const plain = await visitorCard.innerText();
  check("without the percentage, prices and days stay", !plain.includes("%") && plain.includes("7.425") && plain.includes("9.900") && plain.includes("Sale from"), plain);

  // Before its first day and after its last one, a sale is not there
  for (const [when, from, to, note] of [
    ["future", 2, 5, "This sale has not started yet."],
    ["past", -5, -1, "This sale is over."],
  ]) {
    await day.getByLabel("First day").fill(dayFromNow(from));
    await day.getByLabel("Last day").fill(dayFromNow(to));
    await day.getByText(note).waitFor();
    await save.click();
    await saved.waitFor();
    await visitor.reload();
    await visitor.getByRole("button", { name: "Pay with Mercado Pago" }).waitFor();
    await visitor.waitForTimeout(800);
    const text = await visitorCard.innerText();
    check(`a ${when} sale does not show`, text.includes("9.900") && !text.includes("7.425") && !text.includes("On sale"), text);
  }
  await day.getByLabel("On sale", { exact: true }).uncheck();
  await save.click();
  await saved.waitFor();
  check("ending the sale brings the normal price back", (await settings()).party_pass_sale_price_ars === null);
  await browser.close();
  console.log(failures ? `${failures} FAILED` : "all passed");
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error("FAIL", e.message);
  process.exit(1);
});
