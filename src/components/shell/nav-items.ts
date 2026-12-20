/** `icon` is one outline path on a 24px grid, drawn with currentColor (see Sidebar). */
export type NavItem = { label: string; href: string; available: boolean; icon: string };

export const NAV_ITEMS: ReadonlyArray<NavItem> = [
  { label: "בית", href: "/", available: true, icon: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" },
  { label: "לוח שבועי", href: "/calendar", available: true, icon: "M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" },
  { label: "קורסים", href: "/courses", available: true, icon: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" },
  { label: "מטלות", href: "/assignments", available: true, icon: "M9 3h6v4H9zM15 5h2a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2M9 14l2 2 4-4" },
  { label: "מבחנים", href: "/exams", available: true, icon: "M22 10 12 5 2 10l10 5zM6 12v5c3 2.5 9 2.5 12 0v-5" },
  { label: "דוחות", href: "/reports", available: true, icon: "M2 20h20M5 20V10M11 20V4M17 20v-7" },
  { label: "פעילות אחרונה", href: "/activity", available: true, icon: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 7v5l3 2" },
  { label: "הגדרות", href: "/settings", available: true, icon: "M4 6h10M18 6h2M14 4v4M4 12h4M12 12h8M8 10v4M4 18h12M20 18h.01M16 16v4" },
];
