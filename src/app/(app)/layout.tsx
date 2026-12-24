import { Suspense } from "react";
import { Account } from "@/components/shell/Account";
import { BottomNav } from "@/components/shell/BottomNav";
import { DemoBanner } from "@/components/shell/DemoBanner";
import { SignedInDocument } from "@/components/shell/DocumentBoundary";
import { Sidebar } from "@/components/shell/Sidebar";
import { Topbar } from "@/components/shell/Topbar";
import { Toaster } from "@/components/ui/Toaster";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
    <SignedInDocument />
    <Suspense fallback={null}>
      <DemoBanner />
    </Suspense>
    <div className="app-canvas flex min-h-screen flex-col md:flex-row md:gap-3 md:p-3">
      <Sidebar footer={<Account />} />
      {/* The bottom padding keeps the end of the page above the phone's bar. */}
      <div className="flex min-w-0 flex-1 flex-col gap-3 p-3 pb-[calc(0.75rem+var(--bottom-nav))] md:p-0">
        <Topbar />
        <main id="main" tabIndex={-1} className="flex-1 px-1 py-2 md:px-5 md:py-4">
          {children}
        </main>
      </div>
      {/* A child of the canvas itself, not of any glass: backdrop-filter would become what `fixed` is measured from. */}
      <BottomNav footer={<Account />} />
      <Toaster />
    </div>
    </>
  );
}
