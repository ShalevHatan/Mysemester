import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Hebrew } from "next/font/google";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { SkipLink } from "@/components/shell/SkipLink";
import { CANVAS_COOKIE, DEFAULT_CANVAS_THEME, parseCanvasTheme } from "@/domain/canvas-theme";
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

// The page reaches under a phone's rounded corners and home indicator, so the bottom bar can sit
// on the edge; env(safe-area-inset-*) then keeps the content clear of them (globals.css).
export const viewport: Viewport = { viewportFit: "cover" };

// The Content Security Policy allows scripts only by a per-request nonce (src/proxy.ts), and a
// prerendered static shell is built before any request, so its scripts would have no nonce and
// the browser would block them. The root layout therefore waits for the request (outside
// <Suspense>, which `instant = false` allows): every page is rendered per request, with the nonce.
export const instant = false;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  await connection();
  // The canvas color the student picked on this device (settings, "מראה"). Read here, on the
  // server, so the first paint already has it: no flash, and no inline script for the CSP to allow.
  const canvas = parseCanvasTheme((await cookies()).get(CANVAS_COOKIE)?.value);
  return (
    <html lang="he" dir="rtl" className={`${plex.variable} h-full`} data-canvas={canvas === DEFAULT_CANVAS_THEME ? undefined : canvas}>
      <body className="min-h-full">
        <SkipLink />
        {children}
      </body>
    </html>
  );
}
