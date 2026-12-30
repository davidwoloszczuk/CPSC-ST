import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "CPSC eFiling & TIC Prep Workspace",
  description:
    "Importer-owned data preparation and 5-year recordkeeping workspace under 16 CFR Part 1110.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <nav aria-label="Main">
            <Link href="/">Workspace</Link>
            <Link href="/review/fixture-a">TIC review</Link>
            <Link href="/handoff">Broker handoff</Link>
            <Link href="/feature-map">Feature map</Link>
          </nav>
          <span className="badge">Demo mode · synthetic fixtures</span>
        </header>
        {children}
      </body>
    </html>
  );
}
