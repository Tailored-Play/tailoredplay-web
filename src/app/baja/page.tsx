import type { Metadata } from "next";
import { CancellationPage } from "@/components/legal/CancellationPage";

export const metadata: Metadata = {
  title: "Cancel service · Botón de baja de servicio",
};

export default function Page() {
  return <CancellationPage kind="service_end" />;
}
