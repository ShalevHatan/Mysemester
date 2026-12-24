import type { IconName } from "@/components/ui/Icon";

/** `bar`: the page's place in the phone's bottom bar. A page without one is under "עוד" there. */
export type NavItem = { label: string; href: string; available: boolean; icon: IconName; bar?: number };

/** The pages of the navigation, in the order the side panel lists them. */
export const NAV_ITEMS: ReadonlyArray<NavItem> = [
  { label: "בית", href: "/", available: true, icon: "home", bar: 1 },
  { label: "לוח שבועי", href: "/calendar", available: true, icon: "calendar", bar: 2 },
  { label: "קורסים", href: "/courses", available: true, icon: "courses", bar: 4 },
  { label: "מטלות", href: "/assignments", available: true, icon: "assignments", bar: 3 },
  { label: "מבחנים", href: "/exams", available: true, icon: "exams" },
  { label: "פעילות אחרונה", href: "/activity", available: true, icon: "activity" },
  { label: "הגדרות", href: "/settings", available: true, icon: "settings" },
];

/** The phone's bottom bar, in its own order, and what "עוד" holds. */
export const BAR_ITEMS = NAV_ITEMS.filter((i) => i.bar !== undefined).sort((a, b) => a.bar! - b.bar!);
export const MORE_ITEMS = NAV_ITEMS.filter((i) => i.bar === undefined);
