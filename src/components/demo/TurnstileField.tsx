'use client';

import { useEffect, useRef, useState } from 'react';

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const SCRIPT_ATTR = 'data-turnstile';

type Turnstile = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
/** Cloudflare's script, once it has loaded. */
const turnstile = (): Turnstile | undefined => (window as unknown as { turnstile?: Turnstile }).turnstile;

/**
 * The Cloudflare Turnstile check for a form (the demo's): the widget, and a hidden field with
 * the token it gives, which the Server Action passes to the Auth server to verify.
 * The script is added by this component, so it runs under 'strict-dynamic'; its frame is allowed
 * by frame-src on the pages that ask for it (src/lib/security/csp.ts).
 */
export function TurnstileField({ siteKey }: { siteKey: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [token, setToken] = useState('');

  useEffect(() => {
    let widgetId: string | undefined;
    let gone = false;
    const render = () => {
      const api = turnstile();
      if (gone || widgetId !== undefined || !api || !box.current) return;
      widgetId = api.render(box.current, {
        sitekey: siteKey,
        language: 'he',
        // The field below carries the token; the widget's own field would be a second one.
        'response-field': false,
        callback: (value: string) => setToken(value),
        'expired-callback': () => setToken(''),
        'error-callback': () => setToken(''),
      });
    };

    let script = document.querySelector<HTMLScriptElement>(`script[${SCRIPT_ATTR}]`);
    if (turnstile()) {
      render();
    } else {
      if (!script) {
        script = document.createElement('script');
        script.src = SCRIPT_SRC;
        script.async = true;
        script.setAttribute(SCRIPT_ATTR, '');
        document.head.appendChild(script);
      }
      script.addEventListener('load', render);
    }
    return () => {
      gone = true;
      script?.removeEventListener('load', render);
      if (widgetId !== undefined) turnstile()?.remove(widgetId);
    };
  }, [siteKey]);

  return (
    <>
      {/* The widget is 65px tall; the space is kept so the form does not jump when it loads. */}
      <div ref={box} className="min-h-[65px]" />
      <input type="hidden" name="cf-turnstile-response" value={token} readOnly />
    </>
  );
}
