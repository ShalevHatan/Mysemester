"use client";

import { Suspense, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { BAR_ITEMS, MORE_ITEMS } from "./nav-items";
import { isCurrent } from "./Sidebar";

/** One place in the bar: an icon over its name, at least 44px each way. Current: a fill and a heavier name, not color alone. */
const ITEM = "pressable flex min-h-11 w-full flex-col items-center justify-center gap-0.5 rounded-[10px] px-0.5 text-xs font-medium";
const CURRENT_PAGE = "aria-[current=page]:bg-accent-bg aria-[current=page]:font-semibold aria-[current=page]:text-accent";
const CURRENT_MORE = "aria-[current=true]:bg-accent-bg aria-[current=true]:font-semibold aria-[current=true]:text-accent";

type MoreProps = { open: boolean; onOpen: (fromKeyboard: boolean) => void };

/** The bar's five places, marking the current section; "עוד" is current for a page it holds. */
function BarItems({ pathname, open, onOpen }: MoreProps & { pathname: string | null }) {
  return (
    <ul className="flex h-full items-stretch gap-1 px-1.5 py-1">
      {BAR_ITEMS.map((item) => (
        <li key={item.href} className="flex min-w-0 flex-1">
          {/* A plain <a>, not next/link: measured and decided in docs/stages/13-performance.md, "ניסוי 2". */}
          <a href={item.href} aria-current={isCurrent(item.href, pathname) ? "page" : undefined} className={`${ITEM} ${CURRENT_PAGE}`}>
            <Icon name={item.icon} className="size-5" />
            <span className="max-w-full truncate">{item.label}</span>
          </a>
        </li>
      ))}
      <li className="flex min-w-0 flex-1">
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-current={MORE_ITEMS.some((item) => isCurrent(item.href, pathname)) ? "true" : undefined}
          onClick={(event) => onOpen(event.detail === 0)}
          className={`${ITEM} ${CURRENT_MORE}`}
        >
          <Icon name="more" className="size-5" />
          עוד
        </button>
      </li>
    </ul>
  );
}

/** The bar with the current path: the part that waits inside <Suspense>. */
function CurrentBarItems(props: MoreProps) {
  return <BarItems pathname={usePathname()} {...props} />;
}

/** The pages under "עוד", marking the current one. */
function MoreItems({ pathname }: { pathname: string | null }) {
  return (
    <ul className="flex flex-col gap-1">
      {MORE_ITEMS.map((item) => (
        <li key={item.href}>
          <a
            href={item.href}
            aria-current={isCurrent(item.href, pathname) ? "page" : undefined}
            className="pressable flex min-h-11 items-center gap-3 rounded-[10px] px-3 font-medium aria-[current=page]:bg-fill aria-[current=page]:font-semibold aria-[current=page]:text-accent"
          >
            <Icon name={item.icon} className="size-5" />
            {item.label}
          </a>
        </li>
      ))}
    </ul>
  );
}

function CurrentMoreItems() {
  return <MoreItems pathname={usePathname()} />;
}

/**
 * The phone's navigation (below 768px; from there the side panel has it): a bar fixed to the bottom
 * of the screen with four pages and "עוד", which opens the rest and the account (`footer`) in a
 * sheet. The sheet's content is in the document only while it is open, so the email appears once.
 * Opaque, in the frame's color, not glass: the page's white cards scroll under it, and on the
 * black canvas light text over a card showing through would not be readable.
 */
export function BottomNav({ footer = null }: { footer?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [instant, setInstant] = useState(false);

  // The bar goes away at 768px, and its sheet with it.
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 768px)");
    const close = () => {
      if (wide.matches) setOpen(false);
    };
    wide.addEventListener("change", close);
    return () => wide.removeEventListener("change", close);
  }, []);

  const more: MoreProps = {
    open,
    onOpen: (fromKeyboard) => {
      setInstant(fromKeyboard);
      setOpen(true);
    },
  };

  return (
    <>
      <nav
        aria-label="ראשי"
        className="fixed inset-x-0 bottom-0 z-30 h-[var(--bottom-nav)] border-t border-separator bg-[var(--glass-opaque)] shadow-[0_-6px_20px_rgba(16,60,80,0.12)] contrast-more:border-foreground pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:hidden print:hidden"
      >
        <Suspense fallback={<BarItems pathname={null} {...more} />}>
          <CurrentBarItems {...more} />
        </Suspense>
      </nav>
      <Dialog open={open} onOpenChange={setOpen} title="עוד" instant={instant}>
        {open ? (
          <>
            <Suspense fallback={<MoreItems pathname={null} />}>
              <CurrentMoreItems />
            </Suspense>
            {footer}
          </>
        ) : null}
      </Dialog>
    </>
  );
}
