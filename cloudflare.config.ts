import { bindings, defineConfig, defineWorker } from "cf/config";

// Real payments are switched on here and nowhere else (see DEPLOY.md)
const arePaymentsOn = process.env.PAYMENTS_ENABLED === "true";

// A second copy of the site, to try payments with Mercado Pago's test account (see DEPLOY.md)
const isTestSite = process.env.TEST_SITE === "true";

// Lets agents send game drafts, which wait for an admin (see DEPLOY.md)
const areAgentsOn = process.env.AGENT_DRAFTS_ENABLED === "true";

// Enables GIPHY GIF search in party chat (requires GIPHY_API_KEY secret)
const isGiphyOn = process.env.GIPHY_ENABLED === "true";

export default defineConfig({
  worker: defineWorker({
    name: isTestSite ? "tailoredplay-test" : "tailoredplay",
    entrypoint: "vinext/server/fetch-handler",
    domains: [isTestSite ? "test.tailoredplay.net" : "tailoredplay.net"],
    compatibilityDate: "2026-12-17",
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      PAYMENTS_ENABLED: bindings.text(String(arePaymentsOn)),
      R2_BUCKET_NAME: bindings.text("tailoredplay-builds"),
      // Secret values are typed into Cloudflare, never kept in this repository
      R2_ACCOUNT_ID: bindings.secret(),
      R2_ACCESS_KEY_ID: bindings.secret(),
      R2_SECRET_ACCESS_KEY: bindings.secret(),
      ...(arePaymentsOn || areAgentsOn ? { SUPABASE_SERVICE_ROLE_KEY: bindings.secret() } : {}),
      ...(areAgentsOn ? { GAME_LOADER_KEY: bindings.secret() } : {}),
      ...(isGiphyOn ? { GIPHY_API_KEY: bindings.secret() } : {}),
      ...(arePaymentsOn
        ? {
            MERCADOPAGO_ACCESS_TOKEN: bindings.secret(),
            MERCADOPAGO_WEBHOOK_SECRET: bindings.secret(),
          }
        : {}),
    },
  }),
});
