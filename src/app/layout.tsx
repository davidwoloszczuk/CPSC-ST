import { currentAppMode } from "@/composition";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "CPSC eFiling & TIC Prep Workspace",
  description:
    "Importer-owned data preparation and 5-year recordkeeping workspace under 16 CFR Part 1110.",
};

export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: ReactNode }) {
  const mode = currentAppMode();
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <nav aria-label="Main">
            <Link href="/">Workspace</Link>
            <Link href="/upload">Upload PDF</Link>
            <Link href="/review/fixture-a">TIC review</Link>
            <Link href="/handoff">Broker handoff</Link>
            <Link href="/feature-map">Feature map</Link>
          </nav>
          {mode.mode === "demo" ? (
            <span className="badge" data-testid="mode-badge">
              Demo mode · synthetic fixtures
            </span>
          ) : (
            <div className="topbar-side">
              <span className="badge badge-live" data-testid="mode-badge">
                Live vault (beta)
              </span>
              <Link href="/login">Sign in</Link>
              <form action="/auth/sign-out" method="post">
                <button type="submit" className="link-button">
                  Sign out
                </button>
              </form>
            </div>
          )}
        </header>
        {children}
      </body>
    </html>
  );
}
