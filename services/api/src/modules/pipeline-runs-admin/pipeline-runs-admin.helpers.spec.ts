import { IngestProbeEnum, IngestStageStatusEnum, IngestStoreStateEnum, PipelineRunStatusEnum, RunsDayStateEnum } from '@smetka/shared-types';
import { describe, expect, it } from 'vitest';

import { dayState, ingestRunStatus, storeState, summarizeProgress } from './pipeline-runs-admin.helpers.js';
import type { IDayStateInput } from './pipeline-runs-admin.helpers.js';

const S = IngestStageStatusEnum;
const base: IDayStateInput = {
  probe: null,
  archiveStatus: S.Ok,
  parseStatus: S.Ok,
  runRunning: false,
  waitingForSilver: 0,
  waitingForGold: 0,
};

describe('dayState', () => {
  it.each<[string, Partial<IDayStateInput>, RunsDayStateEnum]>([
    ['no ingest row', { archiveStatus: null, parseStatus: null }, RunsDayStateEnum.Missing],
    ['polled, not published', { probe: IngestProbeEnum.NotOut, archiveStatus: S.Skipped, parseStatus: S.Skipped }, RunsDayStateEnum.NotOut],
    ['probe failed', { probe: IngestProbeEnum.ProbeFailed, archiveStatus: S.Skipped, parseStatus: S.Skipped }, RunsDayStateEnum.Failed],
    ['archive failed', { archiveStatus: S.Failed }, RunsDayStateEnum.Failed],
    ['parse interrupted', { parseStatus: S.Interrupted }, RunsDayStateEnum.Failed],
    ['queued in a running run', { archiveStatus: S.Ok, parseStatus: S.Pending, runRunning: true }, RunsDayStateEnum.Running],
    ['left unparsed by a finished run', { archiveStatus: S.Ok, parseStatus: S.Pending }, RunsDayStateEnum.Failed],
    ['archive left running by a finished run', { archiveStatus: S.Running, parseStatus: S.Ok }, RunsDayStateEnum.Failed],
    ['archiving in a running run', { archiveStatus: S.Running, parseStatus: S.Pending, runRunning: true }, RunsDayStateEnum.Running],
    ['listings without silver', { waitingForSilver: 3 }, RunsDayStateEnum.RowsWaiting],
    ['silver without gold', { waitingForGold: 2 }, RunsDayStateEnum.RowsWaiting],
    ['all in', {}, RunsDayStateEnum.Done],
  ])('%s', (_label, over, expected) => {
    expect(dayState({ ...base, ...over })).toBe(expected);
  });
});

describe('store progress', () => {
  it('reads a store state from its page counts', () => {
    expect(storeState([0, 3, 0])).toBe(IngestStoreStateEnum.Pending);
    expect(storeState([1, 3, 0])).toBe(IngestStoreStateEnum.Downloading);
    expect(storeState([0, 3, 1])).toBe(IngestStoreStateEnum.Downloading);
    expect(storeState([3, 3, 0])).toBe(IngestStoreStateEnum.Done);
    expect(storeState([2, 3, 1])).toBe(IngestStoreStateEnum.Failed);
  });

  it('counts a chain’s stores by state', () => {
    expect(summarizeProgress(null)).toBeNull();
    expect(summarizeProgress({})).toBeNull();
    expect(summarizeProgress({ '1': [2, 2, 0], '2': [1, 4, 0], '3': [0, 1, 0], '4': [0, 1, 1] })).toEqual({
      total: 4, done: 1, downloading: 1, pending: 1, failed: 1, pagesDone: 3, pagesTotal: 8,
    });
  });
});

describe('ingestRunStatus', () => {
  const R = PipelineRunStatusEnum;
  const ok = { archiveStatus: S.Ok, parseStatus: S.Ok };
  // Amaro on 2026-12-25: the download failed, the parse of nothing was "ok"
  const failed = { archiveStatus: S.Failed, parseStatus: S.Ok };
  it.each([
    ['one chain failed, the rest came in', R.Failed, [ok, ok, failed], R.Partial],
    ['every chain failed', R.Failed, [failed, failed], R.Failed],
    ['no chain failed: something after them did', R.Failed, [ok, ok], R.Failed],
    ['the script broke with a chain unfinished', R.Failed, [ok, failed, { archiveStatus: S.Pending, parseStatus: S.Pending }], R.Failed],
    ['a run that is still going', R.Running, [ok, failed], R.Running],
    ['skipped chains do not count as in', R.Failed, [failed, { archiveStatus: S.Skipped, parseStatus: S.Skipped }], R.Failed],
  ])('%s', (_label, status, chains, expected) => {
    expect(ingestRunStatus(status, chains)).toBe(expected);
  });
});
