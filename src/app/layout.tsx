import type { Metadata } from "next";
import { IBM_Plex_Sans_Hebrew } from "next/font/google";
import { connection } from "next/server";
import { SkipLink } from "@/components/shell/SkipLink";
import "./globals.css";

const plex = IBM_Plex_Sans_Hebrew({
  variable: "--font-plex",
  weight: ["400", "500", "600"],
  subsets: ["hebrew", "latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "הסמסטר שלי", template: "%s · הסמסטר שלי" },
  description: "מרכז הניהול האישי של הסטודנט לסמסטר",
};

// The Content Security Policy allows scripts only by a per-request nonce (src/proxy.ts), and a
// prerendered static shell is built before any request, so its scripts would have no nonce and
// the browser would block them. The root layout therefore waits for the request (outside
// <Suspense>, which `instant = false` allows): every page is rendered per request, with the nonce.
export const instant = false;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  await connection();
  return (
    <html lang="he" dir="rtl" className={`${plex.variable} h-full`}>
      <body className="min-h-full">
        <SkipLink />
        {children}
      </body>
    </html>
  );
}
