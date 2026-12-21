'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

/** A day's visits: signed-in users, and the demo. */
export type VisitDay = { day: string; users: number; demo: number };

const H = 200;
const PAD = { top: 16, right: 12, bottom: 28, left: 28 };

/** "2026-12-01" -> "1.12". */
const dayLabel = (day: string) => new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'numeric', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));

/**
 * Visits per day, users and demo, over the last 30 days. Oldest on the right (Hebrew reads right to
 * left). Hover, tap or arrow keys move a crosshair that names the day's values; a table shows them all.
 */
export function VisitsChart({ series, since }: { series: VisitDay[]; since: string | null }) {
  const [active, setActive] = useState<number | null>(null);
  // Drawn at the box's real width, so the labels stay 11px on a phone instead of shrinking with it.
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setW(Math.max(280, Math.round(entry.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const titleId = useId();
  const n = series.length;
  const max = Math.max(4, ...series.map((d) => Math.max(d.users, d.demo)));
  const ticks = [0, Math.round(max / 2), max];
  const x = (i: number) => W - PAD.right - (i * (W - PAD.left - PAD.right)) / Math.max(1, n - 1);
  // i counts from the newest day, so the line runs from the inline start (right) into the past.
  const at = (i: number) => series[n - 1 - i];
  const y = (v: number) => PAD.top + (1 - v / max) * (H - PAD.top - PAD.bottom);
  // Days before tracking began are unknown, not zero: no line there, only a shaded "before" band.
  const tracked = since ? series.filter((d) => d.day >= since).length : 0;
  const last = Math.max(0, tracked - 1);
  const path = (key: 'users' | 'demo') =>
    Array.from({ length: tracked }, (_, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(at(i)[key]).toFixed(1)}`).join(' ');
  const empty = tracked === 0 || series.slice(n - tracked).every((d) => d.users === 0 && d.demo === 0);
  const edge = tracked === 0 ? W - PAD.right : tracked >= n ? PAD.left : (x(tracked - 1) + x(tracked)) / 2;

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const i = Math.round(((W - PAD.right - px) * (n - 1)) / (W - PAD.left - PAD.right));
    setActive(Math.max(0, Math.min(last, i)));
  };
  const key = (e: KeyboardEvent<SVGSVGElement>) => {
    // Right is the newer side in RTL.
    if (e.key === 'ArrowLeft') setActive((a) => Math.min(last, (a ?? -1) + 1));
    else if (e.key === 'ArrowRight') setActive((a) => Math.max(0, (a ?? 1) - 1));
    else if (e.key === 'Escape') setActive(null);
    else return;
    e.preventDefault();
  };

  const point = active === null ? null : at(active);
  const totalUsers = series.reduce((s, d) => s + d.users, 0);
  const totalDemo = series.reduce((s, d) => s + d.demo, 0);

  return (
    <section aria-labelledby={titleId} className="material p-5 md:p-6">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={titleId} className="text-card">
            כניסות ביום, 30 הימים האחרונים
          </h2>
          <p className="text-sm text-text-muted">{since ? `נאסף מ-${dayLabel(since)}` : 'האיסוף מתחיל בכניסה הבאה'}</p>
          <p className="font-mono text-[11px] text-text-muted">
            <bdi>daily_visits, demo_daily</bdi>
          </p>
        </div>
        <ul className="flex gap-4 text-sm text-text-muted">
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-4 rounded bg-accent" />
            משתמשים
          </li>
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-4 rounded bg-[var(--adm-demo)]" />
            דמו
          </li>
        </ul>
      </div>

      <div ref={box} className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block w-full touch-pan-y outline-none focus-visible:rounded-lg focus-visible:ring-2 focus-visible:ring-foreground"
          role="img"
          aria-label={`כניסות ב-30 ימים: ${totalUsers} של משתמשים ו-${totalDemo} של דמו. חצים לעבור בין הימים.`}
          tabIndex={0}
          onPointerMove={pick}
          onPointerDown={pick}
          onPointerLeave={() => setActive(null)}
          onKeyDown={key}
          onBlur={() => setActive(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--color-separator)" />
              <text x={PAD.left - 8} y={y(t) + 4} fontSize="11" textAnchor="end" fill="var(--color-text-muted)">
                {t}
              </text>
            </g>
          ))}
          {[0, Math.floor((n - 1) / 2), n - 1].map((i) => (
            <text key={i} x={x(i)} y={H - 8} fontSize="11" textAnchor="middle" fill="var(--color-text-muted)">
              {i === 0 ? 'היום' : dayLabel(at(i).day)}
            </text>
          ))}
          {edge - PAD.left > 1 ? (
            <g aria-hidden="true">
              <rect x={PAD.left} y={PAD.top} width={edge - PAD.left} height={H - PAD.top - PAD.bottom} fill="var(--color-separator)" opacity={0.5} rx={6} />
              {edge - PAD.left > 80 ? (
                <text x={(PAD.left + edge) / 2} y={PAD.top + 16} fontSize="11" textAnchor="middle" fill="var(--color-text-muted)">
                  לפני האיסוף
                </text>
              ) : null}
            </g>
          ) : null}
          {!empty ? (
            <>
              {tracked === 1 ? (
                <>
                  <circle cx={x(0)} cy={y(at(0).demo)} r={3} fill="var(--adm-demo)" />
                  <circle cx={x(0)} cy={y(at(0).users)} r={3.5} fill="var(--color-accent)" />
                </>
              ) : null}
              <path className="adm-line" d={path('demo')} fill="none" stroke="var(--adm-demo)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              <path className="adm-line" d={path('users')} fill="none" stroke="var(--color-accent)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
            </>
          ) : null}
          {point && active !== null ? (
            <g>
              <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--color-text-muted)" strokeDasharray="3 3" />
              <circle cx={x(active)} cy={y(point.users)} r={5} fill="#ffffff" stroke="var(--color-accent)" strokeWidth={2.5} />
              <circle cx={x(active)} cy={y(point.demo)} r={4} fill="#ffffff" stroke="var(--adm-demo)" strokeWidth={2} />
            </g>
          ) : null}
        </svg>
        {empty ? (
          <p className="absolute inset-0 flex items-center justify-center text-sm text-text-muted">עוד אין כניסות. הקו יתחיל להתמלא מהיום.</p>
        ) : null}
        <p aria-live="polite" className="min-h-5 text-sm tabular-nums text-foreground">
          {point && active !== null ? `${active === 0 ? 'היום' : dayLabel(point.day)}: משתמשים ${point.users} · דמו ${point.demo}` : ''}
        </p>
      </div>

      <details className="mt-1 text-sm">
        <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium underline underline-offset-4">הצג כטבלה</summary>
        <table className="mt-2 w-full tabular-nums">
          <thead>
            <tr className="text-start text-text-muted">
              <th scope="col" className="py-1 text-start font-normal">יום</th>
              <th scope="col" className="py-1 text-start font-normal">משתמשים</th>
              <th scope="col" className="py-1 text-start font-normal">דמו</th>
            </tr>
          </thead>
          <tbody>
            {series.slice(n - tracked).reverse().map((d) => (
              <tr key={d.day} className="border-t border-separator">
                <td className="py-1">{dayLabel(d.day)}</td>
                <td className="py-1">{d.users}</td>
                <td className="py-1">{d.demo}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
