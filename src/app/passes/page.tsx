import type { Metadata } from "next";
import { PassesPage } from "@/components/account/PassesPage";

export const metadata: Metadata = {
  title: "Passes",
  description: "Remove ads for everyone in the parties you host.",
};

export default function Page() {
  return <PassesPage />;
}
