import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { sourceHealth } from '@/domain/source-health';

vi.mock('@/app/(app)/settings/sources/actions', () => ({ connectSource: vi.fn(), refreshSources: vi.fn(), disconnectSource: vi.fn() }));

const { SourceCard } = await import('./SourceCard');

const NOW = Date.parse('2026-12-01T12:00:00Z');

/** The card of a Moodle source whose last attempt ended with `code`. */
const card = (code: string | null) => {
  const health = sourceHealth(
    'moodle',
    { created_at: '2026-11-01T08:00:00Z', status: 'active', last_success_at: '2026-12-01T11:00:00Z', last_error_code: code },
    NOW,
  );
  const source = { id: 's1', urlHost: 'moodle27.braude.ac.il', ...health, stale: false, emptyExport: false };
  return renderToStaticMarkup(createElement(SourceCard, { kind: 'moodle', source }));
};

describe('SourceCard: "החלפת הקישור"', () => {
  it.each(['auth_or_moved', 'bad_content_type', 'decrypt', 'no_secret', 'invalid_url', 'http_4xx'])(
    'starts open after %s: only a new link fixes it',
    (code) => {
      const html = card(code);
      expect(html).toContain('הקישור למודל כבר לא עובד. צור קישור חדש במודל והדבק אותו כאן.');
      expect(html).toContain('<details open=""');
    },
  );

  it.each(['network', 'timeout', 'http_5xx', null])('starts closed after %s', (code) => {
    const html = card(code);
    expect(html).toContain('<details');
    expect(html).not.toContain('<details open');
  });
});
