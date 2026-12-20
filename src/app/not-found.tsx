import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/shell/Logo";
import { buttonClasses } from "@/components/ui/Button";

export const metadata: Metadata = { title: "הדף לא נמצא" };

/**
 * A wrong, cut or old link lands here, often as someone's first look at the site: the logo and
 * the name, one sentence, and the way home. On the site's canvas, in one card, like the sign-in page.
 */
export default function NotFound() {
  return (
    <div className="app-canvas flex min-h-screen items-center justify-center px-4 py-10">
      <main id="main" tabIndex={-1} className="material flex w-full max-w-sm flex-col items-center gap-5 p-8 text-center max-sm:p-6">
        <div className="flex items-center gap-2.5 font-semibold">
          <Logo className="size-10" />
          הסמסטר שלי
        </div>
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold">הדף הזה לא נמצא</h1>
          <p className="text-text-muted">ייתכן שהקישור שגוי, חתוך או ישן.</p>
        </div>
        <Link href="/" className={buttonClasses("primary")}>
          חזרה לבית
        </Link>
      </main>
    </div>
  );
}
