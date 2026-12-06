import { beforeEach, describe, expect, it } from 'vitest';
import { fakeSupabase } from '../../../tests/fake-supabase';
import { loadSourceDetail, loadSourceHealth } from './health';

const NOW = Date.parse('2026-12-01T12:00:00Z');
const db = fakeSupabase();
const client = db.client as never;

const ROW = {
  id: 's1',
  url_host: 'moodle27.braude.ac.il',
  status: 'active',
  created_at: '2026-11-01T08:00:00Z',
  last_success_at: '2026-12-01T11:00:00Z',
  last_error_code: null,
};

beforeEach(() => db.reset());

describe('loadSourceHealth', () => {
  it('reads the student’s first source of the kind: the oldest one', async () => {
    db.answer({ data: ROW, error: null });
    await loadSourceHealth(client, 'yedion', NOW);
    expect(db.args('from')).toEqual([['calendar_sources']]);
    expect(db.args('eq')).toEqual([['kind', 'yedion']]);
    expect(db.args('order')).toEqual([['created_at', { ascending: true }]]);
    expect(db.args('limit')).toEqual([[1]]);
  });

  it('answers with the source and its state', async () => {
    db.answer({ data: ROW, error: null });
    expect(await loadSourceHealth(client, 'moodle', NOW)).toEqual({
      failed: false,
      source: {
        id: 's1',
        urlHost: 'moodle27.braude.ac.il',
        connectedAt: '2026-11-01T08:00:00Z',
        lastSuccessAt: '2026-12-01T11:00:00Z',
        lastErrorCode: null,
        synced: true,
        stale: false,
        accessLost: false,
        label: 'מחובר',
      },
    });
  });

  it('judges staleness at the given time, by the kind’s pace', async () => {
    db.answer({ data: { ...ROW, last_success_at: '2026-12-01T05:00:00Z' }, error: null });
    expect((await loadSourceHealth(client, 'moodle', NOW)).source?.stale).toBe(true);
    expect((await loadSourceHealth(client, 'yedion', NOW)).source?.stale).toBe(false);
  });

  it('has no source when none is connected', async () => {
    db.answer({ data: null, error: null });
    expect(await loadSourceHealth(client, 'moodle', NOW)).toEqual({ failed: false, source: null });
  });

  it('says so when the read failed', async () => {
    db.answer({ data: null, error: { code: '42501' } });
    expect(await loadSourceHealth(client, 'moodle', NOW)).toEqual({ failed: true, source: null });
  });
});

describe('loadSourceDetail: the source with what its last successful sync read', () => {
  it('looks at the latest successful run of that source', async () => {
    db.answer({ data: ROW, error: null }, { data: { counts: { seen: 8 } }, error: null });
    const { source } = await loadSourceDetail(client, 'moodle', NOW);
    expect(db.args('from')).toEqual([['calendar_sources'], ['sync_runs']]);
    expect(db.args('eq')).toEqual([
      ['kind', 'moodle'],
      ['source_id', 's1'],
      ['outcome', 'success'],
    ]);
    expect(source).toMatchObject({ id: 's1', label: 'מחובר', emptyExport: false });
  });

  it('flags an export that came back with no items', async () => {
    db.answer({ data: ROW, error: null }, { data: { counts: { added: 0, seen: 0 } }, error: null });
    expect((await loadSourceDetail(client, 'moodle', NOW)).source?.emptyExport).toBe(true);
  });

  it('does not flag one when no run succeeded yet', async () => {
    db.answer({ data: ROW, error: null }, { data: null, error: null });
    expect((await loadSourceDetail(client, 'moodle', NOW)).source?.emptyExport).toBe(false);
  });

  it('reads no runs when no source is connected', async () => {
    db.answer({ data: null, error: null });
    expect(await loadSourceDetail(client, 'moodle', NOW)).toEqual({ failed: false, source: null });
    expect(db.args('from')).toEqual([['calendar_sources']]);
  });

  it('says so when the source could not be read', async () => {
    db.answer({ data: null, error: { code: '42501' } });
    expect(await loadSourceDetail(client, 'moodle', NOW)).toEqual({ failed: true, source: null });
  });
});
