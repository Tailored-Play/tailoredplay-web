import type { NextConfig } from "next";

// Google ads load only once an approved AdSense client id is set
const hasGoogleAds = Boolean(process.env.NEXT_PUBLIC_GOOGLE_ADSENSE_CLIENT_ID);
const GOOGLE_ADS =
  "https://*.googlesyndication.com https://*.google.com https://*.doubleclick.net https://*.googletagservices.com https://*.adtrafficquality.google";

// Cloudflare's bot check, only when its site key is set
const TURNSTILE = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
  ? " https://challenges.cloudflare.com"
  : "";

// Cloudflare Web Analytics (injected at the edge when enabled on the zone)
const CLOUDFLARE_INSIGHTS = " https://static.cloudflareinsights.com";

// React uses eval() in development mode for callstack reconstruction only
const DEV_EVAL = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";

// Unity's loader and framework are scripts served from the game file storage
function getBuildsOrigin(): string {
  const url = process.env.NEXT_PUBLIC_R2_PUBLIC_URL;
  return url && URL.canParse(url) ? ` ${new URL(url).origin}` : "";
}

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${DEV_EVAL} blob:${getBuildsOrigin()}${hasGoogleAds ? ` ${GOOGLE_ADS}` : ""}${TURNSTILE}${CLOUDFLARE_INSIGHTS}`,
      `frame-src 'self'${hasGoogleAds ? ` ${GOOGLE_ADS}` : ""}${TURNSTILE}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self' https: wss: blob: data:",
      "worker-src 'self' blob:",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Unity builds pass through here only on a developer's machine
  ...(process.env.NODE_ENV === "development" && { experimental: { proxyClientMaxBodySize: "500mb" } }),
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
      // Brotli (.br)
      {
        source: "/builds/:slug/:file*.wasm.br",
        headers: [
          { key: "Content-Type", value: "application/wasm" },
          { key: "Content-Encoding", value: "br" },
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/builds/:slug/:file*.js.br",
        headers: [
          { key: "Content-Type", value: "application/javascript" },
          { key: "Content-Encoding", value: "br" },
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/builds/:slug/:file*.data.br",
        headers: [
          { key: "Content-Type", value: "application/octet-stream" },
          { key: "Content-Encoding", value: "br" },
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      // Gzip (.gz)
      {
        source: "/builds/:slug/:file*.wasm.gz",
        headers: [
          { key: "Content-Type", value: "application/wasm" },
          { key: "Content-Encoding", value: "gzip" },
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/builds/:slug/:file*.js.gz",
        headers: [
          { key: "Content-Type", value: "application/javascript" },
          { key: "Content-Encoding", value: "gzip" },
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/builds/:slug/:file*.data.gz",
        headers: [
          { key: "Content-Type", value: "application/octet-stream" },
          { key: "Content-Encoding", value: "gzip" },
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      // Uncompressed builds: revalidate so local rebuilds do not mix stale files
      {
        source: "/builds/:slug/:file*.wasm",
        headers: [
          { key: "Content-Type", value: "application/wasm" },
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
        ],
      },
      {
        source: "/builds/:slug/:file*.data",
        headers: [
          { key: "Content-Type", value: "application/octet-stream" },
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
        ],
      },
      {
        source: "/builds/:slug/:file*.framework.js",
        headers: [
          { key: "Content-Type", value: "application/javascript" },
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
        ],
      },
    ];
  },
};

export default nextConfig;
