import type { Metadata } from "next";
import { GoogleReturn } from "@/components/account/GoogleReturn";

export const metadata: Metadata = {
  title: "Signing you in",
  robots: { index: false },
};

export default function Page() {
  return <GoogleReturn />;
}
