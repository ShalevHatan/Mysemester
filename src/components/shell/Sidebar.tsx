"use client";

import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Logo } from "./Logo";
import { NAV_ITEMS } from "./nav-items";

const ROW = "flex min-h-11 items-center gap-3 rounded-[10px] px-3";

/** The current section: "/" only on the home page, any other item for its own path and below. */
export function isCurrent(href: string, pathname: string | null): boolean {
  if (pathname === null) return false;
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/** The items, marking the current section. */
function NavItems({ pathname }: { pathname: string | null }) {
  return (
    <ul className="flex flex-col gap-1">
      {NAV_ITEMS.map((item) => (
        <li key={item.label}>
          {item.available ? (
            <a
              href={item.href}
              aria-current={isCurrent(item.href, pathname) ? "page" : undefined}
              className={`${ROW} pressable font-medium aria-[current=page]:bg-[var(--glass-fill-strong)] aria-[current=page]:text-accent aria-[current=page]:shadow-[inset_0_1px_0_var(--glass-highlight),0_2px_8px_rgba(16,60,80,0.08)]`}
            >
              <Icon name={item.icon} className="size-5" />
              {item.label}
            </a>
          ) : (
            <span aria-disabled="true" className={`${ROW} text-text-muted`}>
              <Icon name={item.icon} className="size-5" />
              {item.label} (בקרוב)
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The item list with the current path: the part that waits inside <Suspense>. */
function CurrentNavItems() {
  return <NavItems pathname={usePathname()} />;
}

/**
 * The side panel, from 768px up (a phone has BottomNav instead). The current path is request data,
 * so only the item list waits for it (inside <Suspense>, with no current item as the fallback).
 * `footer` (the account) sits at the foot of the panel.
 */
export function Sidebar({ footer = null }: { footer?: ReactNode }) {
  return (
    <aside aria-label="סרגל צד" className="material-heavy sticky top-3 hidden h-[calc(100vh-1.5rem)] w-60 shrink-0 flex-col rounded-[22px] p-3 print:hidden md:flex">
      <Link href="/" className="mb-3 flex min-h-11 items-center gap-2.5 px-2 font-semibold">
        <Logo className="size-8" />
        הסמסטר שלי
      </Link>
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        <nav aria-label="ראשי" className="min-h-0 flex-1 overflow-y-auto">
          <Suspense fallback={<NavItems pathname={null} />}>
            <CurrentNavItems />
          </Suspense>
        </nav>
        {footer}
      </div>
    </aside>
  );
}
