import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";

import { SiteFooter } from "@/components/SiteFooter";
import { PALETTE } from "@/lib/palette";
import "./globals.css";

// One family: the width axis gives the wordmark and display titles their stretch. Latin-ext
// carries the naira sign.
const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin", "latin-ext"],
  axes: ["wdth"],
});

export const metadata: Metadata = {
  title: { default: "Ariya: find something to do in Lagos", template: "%s · Ariya" },
  description:
    "Say the night you want in plain words, like “something chill in Lekki this Friday, under ₦10k”, and get tickets for events across Lagos.",
};

export const viewport: Viewport = { themeColor: PALETTE.night };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-NG" className={archivo.variable}>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only z-50 rounded-pill bg-amber px-4 py-2 font-bold text-night focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:px-4 focus:py-2 focus-visible:outline-porcelain"
        >
          Skip to content
        </a>
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}
