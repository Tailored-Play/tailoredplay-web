import type { Metadata } from "next";
import { CancellationPage } from "@/components/legal/CancellationPage";

export const metadata: Metadata = {
  title: "Cancel a purchase · Botón de arrepentimiento",
};

export default function Page() {
  return <CancellationPage kind="withdrawal" />;
}
