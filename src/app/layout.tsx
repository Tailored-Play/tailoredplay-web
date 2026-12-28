import type { Metadata, Viewport } from "next";
import { Figtree, Gabarito } from "next/font/google";
import "./globals.css";
import { THEME_SCRIPT } from "@/lib/theme-script";
import { HumanCheck } from "@/components/account/HumanCheck";
import { AuthProvider } from "@/providers/AuthProvider";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { PassReturnNotice } from "@/components/account/PassReturnNotice";
import { GoogleAdsScript } from "@/components/ads/GoogleAdsScript";

const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"] });
const gabarito = Gabarito({ variable: "--font-gabarito", subsets: ["latin"] });

const title = "TailoredPlay: party games for teams and friends, in the browser";
const description =
  "Host a party, share one link and play together in seconds. No downloads, and guests need no account.";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
  ),
  title: { default: title, template: "%s | TailoredPlay" },
  description,
  openGraph: {
    title,
    description,
    type: "website",
    siteName: "TailoredPlay",
    images: ["/art/share.jpg"],
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffc629",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      // The script below adds the theme before React starts
      suppressHydrationWarning
      className={`${figtree.variable} ${gabarito.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <AuthProvider>
          <GoogleAdsScript />
          <Navbar />
          <PassReturnNotice />
          <main id="main" className="flex-1">
            {children}
          </main>
          <Footer />
          <HumanCheck />
        </AuthProvider>
      </body>
    </html>
  );
}
