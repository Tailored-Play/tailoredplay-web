// Google ads with a fake Google script: loads only when ads are on, the game never
// waits forever, and a reward needs a finished ad. Local mode; build with
// NEXT_PUBLIC_GOOGLE_ADSENSE_CLIENT_ID=ca-pub-test. Needs the Abyssal Relics build.
const { chromium } = require("playwright-core");
const BASE = process.env.BASE ?? "http://localhost:3055";
let failures = 0;
const check = (name, ok, extra = "") => {
  if (!ok) failures++;
  console.log(ok ? "ok  " : "FAIL", name, extra);
};
const FAKE = `window.__ads=[];window.adsbygoogle={push(c){window.__ads.push(c);
  if(c.type==='preroll')setTimeout(()=>c.adBreakDone({}),1500);
  if(c.type==='reward')c.beforeReward(()=>{window.__finishReward=(seen)=>{seen?c.adViewed():c.adDismissed();c.adBreakDone({})}});}};`;

(async () => {
  const browser = await chromium.launch({ channel: process.env.CHANNEL ?? "chrome", headless: true });
  const start = async ({ adsOn, google }) => {
    const page = await (await browser.newContext()).newPage();
    let requests = 0;
    await page.route("**://pagead2.googlesyndication.com/**", (r) => {
      requests++;
      return google ? r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: FAKE }) : r.abort();
    });
    await page.goto(BASE);
    await page.waitForTimeout(1000);
    await page.evaluate((on) => {
      const m = JSON.parse(localStorage.tp_monetization_v1);
      Object.assign(m, { ads_enabled_globally: on, enable_preroll_ads: on, enable_midgame_ads: on, enable_rewarded_ads: on });
      localStorage.tp_monetization_v1 = JSON.stringify(m);
    }, adsOn);
    await page.reload();
    await page.waitForTimeout(1500);
    await page.locator("button", { hasText: "Host a party" }).click();
    await page.waitForURL("**/party/*");
    // No game starts with one player
    const guest = await page.context().newPage();
    await guest.goto(page.url());
    await page.locator("button:enabled", { hasText: "Start for everyone" }).first().dispatchEvent("click");
    await page.locator("canvas").waitFor();
    return { page, requests: () => requests };
  };
  const overlay = (page) => page.getByText(/Short ad break|Watch this to get/).count();

  const off = await start({ adsOn: false, google: true });
  await off.page.waitForTimeout(1000);
  check("ads off: Google is never contacted, no ad screen", off.requests() === 0 && !(await overlay(off.page)));

  const on = await start({ adsOn: true, google: true });
  await on.page.waitForFunction(() => window.__ads?.some((c) => c.type === "preroll"));
  await on.page.waitForTimeout(2500);
  const asked = await on.page.evaluate(() => window.__ads.filter((c) => c.type === "preroll").length);
  check("one opening ad is asked for", asked === 1, asked);
  check("ads on: opening ad runs, then the game continues", !(await overlay(on.page)));
  for (const seen of [true, false]) {
    await on.page.evaluate(() => {
      delete window.__finishReward;
      window.dispatchEvent(new CustomEvent("TailoredUnityEvent", { detail: { type: "RequestRewardedAd", payload: { placement: "check" } } }));
    });
    await on.page.waitForFunction(() => window.__finishReward);
    await on.page.evaluate((s) => window.__finishReward(s), seen);
    await on.page.waitForTimeout(500);
    check(`reward ad ${seen ? "finished" : "closed early"}: game continues`, !(await overlay(on.page)));
  }

  const blocked = await start({ adsOn: true, google: false });
  await blocked.page.getByText(/Back in/).waitFor();
  check("ad blocker: our placeholder shows", true);
  // The countdown runs slowly while several games load at once
  await blocked.page.getByText(/Back in/).waitFor({ state: "hidden", timeout: 60000 });
  check("ad blocker: the game continues after it", true);

  await browser.close();
  console.log(failures ? `${failures} FAILED` : "all passed");
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error("STOPPED", e.message.slice(0, 600));
  process.exit(1);
});
