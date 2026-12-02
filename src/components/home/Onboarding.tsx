import Link from 'next/link';
import { Card } from '@/components/ui/Card';

const STEPS = [
  { title: 'חבר את המודל', note: 'המטלות וההגשות שלך, מלוח השנה של המודל.' },
  { title: 'חבר את הידיעון', note: 'המבחנים ומערכת השעות, מתחנת המידע.' },
] as const;

/** The first screen of a student with no source and no items: never an empty page. */
export function Onboarding() {
  return (
    <Card title="נתחיל לבנות את הסמסטר" className="max-w-2xl">
      <ol className="flex flex-col divide-y divide-separator">
        {STEPS.map((step, i) => (
          <li key={step.title} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
            <span
              aria-hidden="true"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-bg font-semibold text-accent tabular-nums"
            >
              {i + 1}
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <Link href="/settings/sources" className="inline-flex min-h-11 items-center self-start font-medium text-accent underline underline-offset-4">
                {step.title}
              </Link>
              <p className="text-sm text-text-muted">{step.note}</p>
            </div>
          </li>
        ))}
      </ol>
      <Link href="/welcome" className="inline-flex min-h-11 items-center self-start font-medium text-accent underline underline-offset-4">
        להדרכה צעד אחר צעד
      </Link>
    </Card>
  );
}
