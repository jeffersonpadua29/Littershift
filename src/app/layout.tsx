import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LetterShift — one letter changes everything",
  description: "A quick-fire word game for your favorite people. Start a room, share the link, and play.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
