// The admin page uploads a Unity .zip to storage and the catalog points at it.
// Same setup as passes-flow.js, plus fake-r2.mjs, NEXT_PUBLIC_R2_PUBLIC_URL set to
// it when building, and stub R2_* keys when starting.
const { chromium } = require("playwright-core");
const JSZip = require("jszip");
const BASE = process.env.BASE ?? "http://localhost:3068";
const SUPA = process.env.SUPA ?? "http://localhost:3056";
const R2 = process.env.R2 ?? "http://localhost:3058";
let failures = 0;
const check = (name, ok, extra = "") => {
  if (!ok) failures++;
  console.log(ok ? "ok  " : "FAIL", name, extra);
};
const sql = async (statement) =>
  (await fetch(`${SUPA}/sql`, { method: "POST", body: JSON.stringify({ sql: statement }) })).json();

(async () => {
  const browser = await chromium.launch({ channel: process.env.CHANNEL ?? "chrome", headless: true });
  const context = await browser.newContext({ bypassCSP: true, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const uploads = [];
  let isRefused = false;
  await context.route("https://*.r2.cloudflarestorage.com/**", async (route) => {
    const request = route.request();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (isRefused) return route.fulfill({ status: 403, headers: cors });
    const url = new URL(request.url());
    uploads.push({ url, headers: request.headers() });
    await fetch(`${R2}/${url.pathname.slice(url.pathname.indexOf("/builds/") + 1)}`, { method: "PUT", body: request.postDataBuffer() });
    await route.fulfill({ status: 200, headers: cors });
  });

  await page.goto(BASE);
  await page.waitForTimeout(1000);
  await page.locator("header button").last().click();
  await page.getByLabel("Email", { exact: true }).fill("uploader@example.com");
  await page.getByRole("button", { name: "Send me a code" }).click();
  await page.getByLabel("Code from the email").fill("123456");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByText("Signed in as").waitFor();
  await sql("update profiles set role = 'admin' where id = (select id from auth.users where email = 'uploader@example.com')");
  await page.goto(`${BASE}/admin`);

  const upload = async () => {
    const zip = new JSZip();
    for (const name of ["loader.js", "framework.js.br", "wasm.br", "data.br"]) zip.file(`Build/WebGL_Build.${name}`, name);
    await page.locator("li, div", { hasText: "Abyssal Relics" }).getByRole("button", { name: /edit/i }).first().click();
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "game.zip", mimeType: "application/zip", buffer: await zip.generateAsync({ type: "nodebuffer" }),
    });
    await page.getByText("Extracted 4").waitFor();
    await page.getByRole("button", { name: /Update Game/ }).click();
  };
  const address = async () => (await sql("select r2_base_url from games where slug = 'abyssal-relics'"))[0].r2_base_url;

  await upload();
  await page.getByText(/saved! Build Base URL/).waitFor();
  const first = await address();
  check("the game points at its own version folder", /\/builds\/abyssal-relics\/\d{14}$/.test(first), first);
  check("all four files arrive", uploads.length === 4);
  check("no checksum of an empty file is signed", uploads.every((u) => !u.url.search.includes("checksum")));
  const wasm = uploads.find((u) => u.url.pathname.endsWith(".wasm.br"));
  check("compressed files say so", wasm?.headers["content-encoding"] === "br" && wasm.headers["content-type"] === "application/wasm");
  check("the files can be read back", (await fetch(`${first}/Build.loader.js`)).ok);

  isRefused = true;
  await upload();
  await page.getByText(/The game was not saved/).waitFor();
  check("a refused upload keeps the working version", (await address()) === first);

  await browser.close();
  console.log(failures ? `${failures} FAILED` : "all passed");
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error("STOPPED", e.message.slice(0, 600));
  process.exit(1);
});
