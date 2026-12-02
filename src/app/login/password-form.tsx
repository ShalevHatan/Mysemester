'use client';

import { useActionState } from 'react';
import { buttonClasses } from '@/components/ui/Button';
import { loginErrorMessage } from '@/lib/auth/messages';
import { signInWithPassword, type PasswordLoginState } from './actions';

const initial: PasswordLoginState = { error: null };

export function PasswordForm() {
  const [state, action, pending] = useActionState(signInWithPassword, initial);
  const message = loginErrorMessage(state.error);

  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        מייל
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          className="min-h-11 rounded-md border border-checkbox-border bg-white px-3"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        סיסמה
        <input
          type="password"
          name="password"
          required
          autoComplete="current-password"
          className="min-h-11 rounded-md border border-checkbox-border bg-white px-3"
        />
      </label>
      {message ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {message}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className={buttonClasses('secondary')}
      >
        כניסה
      </button>
    </form>
  );
}
