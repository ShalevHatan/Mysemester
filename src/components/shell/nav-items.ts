export type NavItem = { label: string; href: string; available: boolean };

export const NAV_ITEMS: ReadonlyArray<NavItem> = [
  { label: "הקורסים שלי", href: "/", available: true },
  { label: "יומן", href: "/calendar", available: true },
  { label: "קורסים", href: "/courses", available: false },
  { label: "מטלות", href: "/assignments", available: false },
  { label: "מבחנים", href: "/exams", available: false },
  { label: "דוחות", href: "/reports", available: false },
  { label: "פעילות אחרונה", href: "/activity", available: false },
  { label: "הגדרות", href: "/settings/sources", available: true },
];
