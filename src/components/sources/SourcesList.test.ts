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

/** A healthy connected source on the given host. */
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
const NO_MATCHES: { pending: PendingCourse[]; waiting: PendingCourse[]; options: MatchOption[] } = { pending: [], waiting: [], options: [] };

const MOODLE_FORM = 'קישור לוח השנה מהמודל';
const YEDION_FORM = 'קישור היומן מתחנת המידע';
const HOW_TO = 'איך מוצאים את הקישור';

const FAILED = 'לא הצלחנו לטעון את המקורות. נסה לרענן את הדף.';

/** A source as the page read it: connected, not connected (null), or a read that failed. */
type Read = SourceView | null | 'failed';
const read = (r: Read = null) => (r === 'failed' ? { failed: true, source: null } : { failed: false, source: r });

/** The list as static HTML; a source left out is not connected. */
const render = (sources: { moodle?: Read; yedion?: Read }, matches = NO_MATCHES) =>
  renderToStaticMarkup(createElement(SourcesList, { moodle: read(sources.moodle), yedion: read(sources.yedion), matches }));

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
    const html = render({}, { pending: [{ courseId: 'c1', name: 'אלגוריתמים' }], waiting: [], options: [] });
    expect(html).toContain('קורסים לאישור התאמה');
  });

  it('folds away the courses no Moodle course fits, without asking about them', () => {
    const html = render({}, { pending: [], waiting: [{ courseId: 'c1', name: 'מבוא לפיזיקה' }], options: [] });
    expect(html).not.toContain('קורסים לאישור התאמה');
    expect(html).toContain('<details');
    expect(html).toContain('קורסים מהידיעון שעוד לא הופיעו במודל (1)');
  });

  it('says nothing about a failed load when every source was read', () => {
    expect(render({})).not.toContain(FAILED);
    expect(render({ moodle: MOODLE, yedion: YEDION })).not.toContain(FAILED);
  });

  describe('a source that could not be read', () => {
    it('is said in an alert, and Moodle is not offered as if it were not connected', () => {
      const html = render({ moodle: 'failed' });
      expect(html).toContain(`<p role="alert" class="text-danger">${FAILED}</p>`);
      expect(html).not.toContain(HOW_TO);
      expect(html).not.toContain(MOODLE_FORM);
    });

    it('leaves the other source as it is', () => {
      expect(render({ moodle: 'failed' })).toContain(YEDION_FORM);
      expect(render({ moodle: 'failed', yedion: YEDION })).toContain('מחובר · <bdi>info.braude.ac.il</bdi>');
    });

    it('is the same for the Yedion', () => {
      const html = render({ moodle: MOODLE, yedion: 'failed' });
      expect(html).toContain(FAILED);
      expect(html).toContain('מחובר · <bdi>moodle27.braude.ac.il</bdi>');
      expect(html).not.toContain(YEDION_FORM);
      expect(html).not.toContain('ידיעון (תחנת המידע)');
    });

    it('is said once when both could not be read', () => {
      const html = render({ moodle: 'failed', yedion: 'failed' });
      expect(html.split(FAILED)).toHaveLength(2);
      expect(html).not.toContain(MOODLE_FORM);
      expect(html).not.toContain(YEDION_FORM);
    });
  });
});
