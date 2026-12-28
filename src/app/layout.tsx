import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/providers/AuthProvider";
import { Navbar } from "@/components/layout/Navbar";
import { PassReturnNotice } from "@/components/account/PassReturnNotice";
import { GoogleAdsScript } from "@/components/ads/GoogleAdsScript";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "TailoredPlay — Instant Browser Party Games for Teams",
  description:
    "Host a private party room in seconds and play browser-based multiplayer team-building games together. No downloads or accounts required.",
  openGraph: {
    title: "TailoredPlay — Instant Browser Party Games for Teams",
    description:
      "Join a live party room in your browser and play multiplayer team-building games together.",
    type: "website",
    siteName: "TailoredPlay",
  },
  twitter: {
    card: "summary_large_image",
    title: "TailoredPlay — Instant Browser Party Games for Teams",
    description:
      "Join a live party room in your browser and play multiplayer team-building games together.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-slate-950 text-slate-100 selection:bg-indigo-500 selection:text-white">
        <AuthProvider>
          <GoogleAdsScript />
          <Navbar />
          <PassReturnNotice />
          <main className="flex-1">{children}</main>
          <footer className="border-t border-slate-900 bg-slate-950/90 py-5">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 text-xs text-slate-400 sm:px-6">
              <span>© {new Date().getFullYear()} TailoredPlay</span>
              <div className="flex items-center gap-4">
                <Link href="/privacy" className="hover:text-slate-300">
                  Privacy Policy
                </Link>
                <Link href="/terms" className="hover:text-slate-300">
                  Terms of Service
                </Link>
              </div>
            </div>
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}
