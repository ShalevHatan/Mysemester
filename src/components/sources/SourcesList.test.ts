import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { MatchOption, PendingCourse } from './CourseMatchList';
import type { SourceView } from './SourceCard';

vi.mock('@/app/(app)/settings/sources/actions', () => ({
  connectSource: vi.fn(),
  refreshSources: vi.fn(),
  disconnectSource: vi.fn(),
  mergeCourse: vi.fn(),
  keepCourseSeparate: vi.fn(),
}));

const { SourcesList } = await import('./SourcesList');

const connected = (urlHost: string): SourceView => ({
  id: 's1',
  urlHost,
  label: 'מחובר',
  lastSuccessAt: '2026-12-01T11:00:00Z',
  lastErrorCode: null,
  accessLost: false,
  stale: false,
  emptyExport: false,
});
const MOODLE = connected('moodle27.braude.ac.il');
const YEDION = connected('info.braude.ac.il');
const NO_MATCHES: { pending: PendingCourse[]; options: MatchOption[] } = { pending: [], options: [] };

const MOODLE_FORM = 'קישור לוח השנה מהמודל';
const YEDION_FORM = 'קישור היומן מתחנת המידע';
const HOW_TO = 'איך מוצאים את הקישור';

const render = (sources: { moodle?: SourceView | null; yedion?: SourceView | null }, matches = NO_MATCHES) =>
  renderToStaticMarkup(createElement(SourcesList, { moodle: sources.moodle ?? null, yedion: sources.yedion ?? null, matches }));

describe('SourcesList', () => {
  it('shows how to connect each source that is not connected', () => {
    const html = render({});
    expect(html).toContain(HOW_TO);
    expect(html).toContain(MOODLE_FORM);
    expect(html).toContain(YEDION_FORM);
  });

  it('shows the card of a connected source instead of how to connect it', () => {
    const html = render({ moodle: MOODLE });
    expect(html).toContain('מחובר · <bdi>moodle27.braude.ac.il</bdi>');
    expect(html).not.toContain(HOW_TO);
    expect(html).toContain(YEDION_FORM);
  });

  it('shows both cards when both are connected', () => {
    const html = render({ moodle: MOODLE, yedion: YEDION });
    expect(html).toContain('מחובר · <bdi>moodle27.braude.ac.il</bdi>');
    expect(html).toContain('מחובר · <bdi>info.braude.ac.il</bdi>');
    expect(html).not.toContain(HOW_TO);
  });

  it('lists the courses that wait to be matched, only when there are any', () => {
    expect(render({})).not.toContain('קורסים לאישור התאמה');
    const html = render({}, { pending: [{ courseId: 'c1', name: 'אלגוריתמים' }], options: [] });
    expect(html).toContain('קורסים לאישור התאמה');
  });
});
