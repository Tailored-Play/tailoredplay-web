// A finished game must leave the tab's memory: plays four matches and compares the tabs' size.
// Windows only (it asks PowerShell for the size). Needs a real Unity build of abyssal-relics.
// Same setup as passes-flow.js. Run it alone.
const { chromium } = require("playwright-core");
const { execSync } = require("child_process");
const BASE = process.env.BASE ?? "http://localhost:3068";
(async () => {
  const browser = await chromium.launch({ channel: process.env.CHANNEL ?? "chrome", headless: true, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
  const cdp = await browser.newBrowserCDPSession();
  const biggestTab = async () => {
    const { processInfo } = await cdp.send("SystemInfo.getProcessInfo");
    const ids = processInfo.filter((p) => p.type === "renderer").map((p) => p.id);
    const sizes = execSync(`powershell -NoProfile -c "Get-Process -Id ${ids.join(",")} -EA 0 | % { [int]($_.PrivateMemorySize64/1MB) }"`);
    return Math.max(...sizes.toString().trim().split(/\s+/).map(Number));
  };
  const open = async (url) => {
    const page = await (await browser.newContext({ bypassCSP: true, locale: "en-US" })).newPage();
    await page.addInitScript(() =>
      window.addEventListener("TailoredUnityEvent", (e) => e.detail.type === "OnUnityReady" && (window.__ready = (window.__ready ?? 0) + 1)));
    await page.goto(url);
    return page;
  };
  const host = await open(BASE);
  await host.getByRole("button", { name: "Host a party" }).click();
  await host.waitForURL("**/party/*");
  const guest = await open(host.url());
  await host.getByText("Players (2/8)").waitFor();
  const sizes = [];
  for (let i = 1; i <= 4; i++) {
    await host.getByRole("button", { name: i === 1 ? "Start for everyone" : "Play again" }).click();
    await Promise.all([host, guest].map((p) => p.waitForFunction((n) => window.__ready >= n, i, { timeout: 40000 })));
    await host.waitForTimeout(3000);
    // The browser clears a finished game when it likes, so ask for it before measuring
    for (const page of [host, guest]) {
      const tab = await page.context().newCDPSession(page);
      await tab.send("HeapProfiler.collectGarbage");
      await tab.detach();
    }
    await host.waitForTimeout(1000);
    sizes.push(await biggestTab());
    await host.getByRole("button", { name: "Finish and see standings" }).click();
    await host.getByRole("button", { name: "Play again" }).waitFor();
  }
  await browser.close();
  // The last finished game may still be there, so matches 2 and 4 are compared
  const isFine = sizes[3] < sizes[1] + 250;
  console.log(isFine ? "ok  " : "FAIL", "finished games leave the memory:", sizes.join(", "), "MB");
  process.exit(isFine ? 0 : 1);
})().catch((e) => {
  console.error("FAIL", e.message);
  process.exit(1);
});
