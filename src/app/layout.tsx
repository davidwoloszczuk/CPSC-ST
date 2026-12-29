import type { Metadata } from "next";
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
      <body>{children}</body>
    </html>
  );
}
