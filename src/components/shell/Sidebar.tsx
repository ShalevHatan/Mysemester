"use client";

import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { buttonClasses } from "@/components/ui/Button";
import { Logo } from "./Logo";
import { NAV_ITEMS } from "./nav-items";

const ROW = "flex min-h-11 items-center gap-3 rounded-[10px] px-3";

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-5 shrink-0">
      <path d={d} />
    </svg>
  );
}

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
              <Icon d={item.icon} />
              {item.label}
            </a>
          ) : (
            <span aria-disabled="true" className={`${ROW} text-text-muted`}>
              <Icon d={item.icon} />
              {item.label} (בקרוב)
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function CurrentNavItems() {
  return <NavItems pathname={usePathname()} />;
}

/**
 * The navigation. The current path is request data, so only the item list waits for it (inside
 * <Suspense>, with no current item as the fallback): the toggle never remounts and keeps focus.
 * `footer` (the account) sits under the items: at the foot of the panel, inside the menu on phones.
 */
export function Sidebar({ footer = null }: { footer?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      toggleRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    // The heavier sidebar material: a strip on phones, a floating inset panel from md up.
    <aside aria-label="סרגל צד" className="material-heavy border-x-0 border-t-0 p-2 print:hidden md:sticky md:top-3 md:h-[calc(100vh-1.5rem)] md:flex md:w-60 md:shrink-0 md:flex-col md:rounded-[22px] md:border md:p-3">
      <Link href="/" className="mb-3 hidden min-h-11 items-center gap-2.5 px-2 font-semibold md:flex">
        <Logo className="size-8" />
        הסמסטר שלי
      </Link>
      <div className="flex items-center gap-2 md:hidden">
        <Logo className="size-9" />
        <button
          ref={toggleRef}
          type="button"
          aria-controls="site-nav"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className={buttonClasses("glass")}
        >
          תפריט
        </button>
      </div>
      <div id="site-nav" className={`${open ? "flex" : "hidden"} mt-2 flex-col gap-3 md:mt-0 md:flex md:min-h-0 md:flex-1`}>
        <nav aria-label="ראשי" className="md:min-h-0 md:flex-1 md:overflow-y-auto">
          <Suspense fallback={<NavItems pathname={null} />}>
            <CurrentNavItems />
          </Suspense>
        </nav>
        {footer}
      </div>
    </aside>
  );
}
