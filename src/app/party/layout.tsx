import type { Metadata } from "next";

const title = "You are invited to a party on TailoredPlay";
const description = "Open the link to join. No download and no account needed.";

/** What a chat shows when someone pastes an invite link. */
export const metadata: Metadata = {
  title: "Party",
  description,
  robots: { index: false },
  openGraph: { title, description, images: ["/art/share.jpg"] },
};

export default function PartyLayout({ children }: { children: React.ReactNode }) {
  return children;
}
