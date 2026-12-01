import { IngestProbeEnum, IngestStageStatusEnum, RunsDayStateEnum } from '@smetka/shared-types';
import { describe, expect, it } from 'vitest';

import { dayState } from './pipeline-runs-admin.helpers.js';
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
