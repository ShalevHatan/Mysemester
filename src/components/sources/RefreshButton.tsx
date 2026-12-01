'use client';

import { useState, useTransition } from 'react';
import { refreshSources } from '@/app/(app)/settings/sources/actions';
import { sourceErrorMessage } from '@/lib/sync/error-messages';

export function RefreshButton() {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);

  const onClick = () => {
    setMessage(null);
    start(async () => {
      const { results } = await refreshSources();
      const failed = results.find((r) => r.outcome === 'error' || r.outcome === 'rate_limited');
      if (failed) setMessage({ text: sourceErrorMessage(failed.code ?? 'internal'), isError: true });
      else setMessage({ text: 'הסנכרון הושלם.', isError: false });
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={onClick}
        disabled={pending}
        aria-busy={pending}
        className="pressable min-h-11 rounded-md border border-neutral-900 px-6 font-medium disabled:opacity-60"
      >
        רענן עכשיו
      </button>
      {message?.isError ? (
        <p role="alert" className="text-sm text-accent">
          {message.text}
        </p>
      ) : (
        <p role="status" className="text-sm text-text-muted">
          {pending ? 'מסנכרן…' : (message?.text ?? '')}
        </p>
      )}
    </div>
  );
}
