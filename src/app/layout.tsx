import type { Metadata } from "next";
import { IBM_Plex_Sans_Hebrew } from "next/font/google";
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

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="he" dir="rtl" className={`${plex.variable} h-full`}>
      <body className="min-h-full">
        <SkipLink />
        {children}
      </body>
    </html>
  );
}
