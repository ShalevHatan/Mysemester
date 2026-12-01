"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { buttonClasses } from "@/components/ui/Button";
import { NAV_ITEMS } from "./nav-items";

const ROW = "flex min-h-11 items-center rounded-[10px] px-3";

export function Sidebar() {
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();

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
    <div className="material-heavy border-x-0 border-t-0 p-2 md:sticky md:top-3 md:h-[calc(100vh-1.5rem)] md:w-60 md:shrink-0 md:rounded-2xl md:border md:p-3">
      <button
        ref={toggleRef}
        type="button"
        aria-controls="site-nav"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={buttonClasses("secondary", "md:hidden")}
      >
        תפריט
      </button>
      <nav
        id="site-nav"
        aria-label="ראשי"
        className={`${open ? "block" : "hidden"} mt-2 md:mt-0 md:block`}
      >
        <ul className="flex flex-col gap-1">
          {NAV_ITEMS.map((item) => (
            <li key={item.label}>
              {item.available ? (
                <a
                  href={item.href}
                  aria-current={item.href === pathname ? "page" : undefined}
                  className={`${ROW} pressable font-medium aria-[current=page]:bg-accent-bg aria-[current=page]:text-accent`}
                >
                  {item.label}
                </a>
              ) : (
                <span aria-disabled="true" className={`${ROW} text-text-muted`}>
                  {item.label} (בקרוב)
                </span>
              )}
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
