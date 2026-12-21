import type { IconName } from "@/components/ui/Icon";

export type NavItem = { label: string; href: string; available: boolean; icon: IconName };

/** The pages of the navigation, in the order it lists them. */
export const NAV_ITEMS: ReadonlyArray<NavItem> = [
  { label: "בית", href: "/", available: true, icon: "home" },
  { label: "לוח שבועי", href: "/calendar", available: true, icon: "calendar" },
  { label: "קורסים", href: "/courses", available: true, icon: "courses" },
  { label: "מטלות", href: "/assignments", available: true, icon: "assignments" },
  { label: "מבחנים", href: "/exams", available: true, icon: "exams" },
  { label: "פעילות אחרונה", href: "/activity", available: true, icon: "activity" },
  { label: "הגדרות", href: "/settings", available: true, icon: "settings" },
];
