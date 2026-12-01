import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" tabIndex={-1} className="mx-auto flex w-full max-w-sm flex-col gap-4 px-4 py-16">
      <h1 className="text-2xl font-semibold">הדף לא נמצא</h1>
      <p className="text-text-muted">ייתכן שהקישור שגוי או שהדף עוד לא נבנה.</p>
      <Link
        href="/"
        className="pressable inline-flex min-h-11 items-center self-start rounded-md border border-neutral-900 px-4 font-medium"
      >
        חזרה ללוח הבקרה
      </Link>
    </main>
  );
}
