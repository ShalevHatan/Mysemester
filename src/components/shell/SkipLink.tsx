/** "דלג לתוכן": seen only when the keyboard focuses it; jumps past the navigation to #main. */
export function SkipLink() {
  return (
    <nav aria-label="דילוג">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:flex focus:min-h-11 focus:items-center focus:rounded-md focus:border focus:border-foreground focus:bg-background focus:px-4"
      >
        דלג לתוכן
      </a>
    </nav>
  );
}
