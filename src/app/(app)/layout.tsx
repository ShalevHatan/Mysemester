import { Suspense } from "react";
import { Account } from "@/components/shell/Account";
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
      <div className="flex min-w-0 flex-1 flex-col gap-3 p-3 md:p-0">
        <Topbar />
        <main id="main" tabIndex={-1} className="flex-1 px-1 py-2 md:px-5 md:py-4">
          {children}
        </main>
      </div>
      <Toaster />
    </div>
    </>
  );
}
