import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  fetchManagerBoard,
  ManagerBoardPinError,
  mapManagerBoard,
  PublicBoardKeyError,
} from '../src/services/taskTimingRecords.js';
import {
  formatCountdown,
  formatElapsedMinutes,
  getReportElapsedMinutes,
  isManagerOperatorAlert,
  sortManagerOperators,
  TV_MANAGER_IDLE_MS,
  TV_MANAGER_STALE_REPORT_MINUTES,
} from '../src/utils/tvBoard.js';

test('manager idle timeout is 3 minutes and countdown formats mm:ss', () => {
  assert.equal(TV_MANAGER_IDLE_MS, 180_000);
  assert.equal(formatCountdown(180_000), '3:00');
  assert.equal(formatCountdown(61_200), '1:02');
  assert.equal(formatCountdown(5_000), '0:05');
  assert.equal(formatCountdown(-100), '0:00');
});

test('mapManagerBoard normalizes operator rows and computes defectTotal fallback', () => {
  const mapped = mapManagerBoard({
    today: '2026-12-05',
    operators: [
      {
        operator_id: '26',
        operator_name: '林祐香',
        good_count: '340',
        defect_missing: 2,
        defect_deform: 1,
        defect_appearance: 0,
        defect_other: 1,
        record_count: '3',
        avg_efficiency: '112.4',
        last_report_time: '15:20',
        last_part_number: '55514-02340',
        last_product_name: '右前門飾板',
      },
      {
        operator_id: '',
        operator_name: '',
        good_count: 10,
        avg_efficiency: null,
      },
    ],
  });

  assert.equal(mapped.today, '2026-12-05');
  assert.equal(mapped.operators.length, 2);
  assert.deepEqual(mapped.operators[0], {
    operatorId: '26',
    operatorName: '林祐香',
    goodCount: 340,
    defectMissing: 2,
    defectDeform: 1,
    defectAppearance: 0,
    defectOther: 1,
    defectTotal: 4,
    recordCount: 3,
    avgEfficiency: 112.4,
    lastReportTime: '15:20',
    lastPartNumber: '55514-02340',
    lastProductName: '右前門飾板',
  });
  assert.equal(mapped.operators[1].operatorName, '未命名');
  assert.equal(mapped.operators[1].avgEfficiency, null);
});

test('sortManagerOperators supports alert-first, good, efficiency (lowest first), and defects (highest first)', () => {
  const rows = [
    { operatorId: '1', goodCount: 200, avgEfficiency: 105, defectTotal: 2, defectMissing: 0 },
    { operatorId: '2', goodCount: 320, avgEfficiency: 88, defectTotal: 1, defectMissing: 1 },
    { operatorId: '3', goodCount: 150, avgEfficiency: null, defectTotal: 6, defectMissing: 2 },
    { operatorId: '4', goodCount: 280, avgEfficiency: 82, defectTotal: 0, defectMissing: 0 },
  ];

  // Alert priority: missing+lowEff (2) > missing (3) > lowEff (4) > normal (1)
  assert.deepEqual(sortManagerOperators(rows, 'alert').map(r => r.operatorId), ['2', '3', '4', '1']);
  assert.deepEqual(sortManagerOperators(rows, 'good').map(r => r.operatorId), ['2', '4', '1', '3']);
  assert.deepEqual(sortManagerOperators(rows, 'efficiency').map(r => r.operatorId), ['4', '2', '1', '3']);
  assert.deepEqual(sortManagerOperators(rows, 'defects').map(r => r.operatorId), ['3', '1', '2', '4']);
  assert.equal(isManagerOperatorAlert(rows[0]), false);
  assert.equal(isManagerOperatorAlert(rows[1]), true);
  assert.equal(isManagerOperatorAlert(rows[3]), true);
});

test('elapsed report time computes minutes since HH:MM and formats concise labels', () => {
  const now = new Date('2026-12-05T15:30:00');
  assert.equal(TV_MANAGER_STALE_REPORT_MINUTES, 90);
  assert.equal(getReportElapsedMinutes('15:30', now), 0);
  assert.equal(getReportElapsedMinutes('15:18', now), 12);
  assert.equal(getReportElapsedMinutes('13:35', now), 115);
  assert.equal(getReportElapsedMinutes('16:00', now), null);
  assert.equal(getReportElapsedMinutes('', now), null);

  assert.equal(formatElapsedMinutes(0), '剛剛');
  assert.equal(formatElapsedMinutes(12), '12 分鐘前');
  assert.equal(formatElapsedMinutes(90), '1.5 小時前');
  assert.equal(formatElapsedMinutes(120), '2 小時前');
});

test('fetchManagerBoard validates missing key/pin and maps 28000 / 28P01 errors', async () => {
  await assert.rejects(
    () => fetchManagerBoard({ key: '', pin: '1234', supabaseUrl: 'https://example.supabase.co', publishableKey: 'pk' }),
    PublicBoardKeyError,
  );
  await assert.rejects(
    () => fetchManagerBoard({ key: 'board-key', pin: '', supabaseUrl: 'https://example.supabase.co', publishableKey: 'pk' }),
    ManagerBoardPinError,
  );

  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ code: '28P01' }), { status: 400 });
    await assert.rejects(
      () => fetchManagerBoard({ key: 'board-key', pin: '9999', supabaseUrl: 'https://example.supabase.co', publishableKey: 'pk' }),
      ManagerBoardPinError,
    );

    globalThis.fetch = async () => new Response(JSON.stringify({ code: '28000' }), { status: 400 });
    await assert.rejects(
      () => fetchManagerBoard({ key: 'bad-key', pin: '1234', supabaseUrl: 'https://example.supabase.co', publishableKey: 'pk' }),
      PublicBoardKeyError,
    );

    globalThis.fetch = async () => new Response(JSON.stringify({ today: '2026-12-05', operators: [{ operator_id: '26', operator_name: '林祐香', good_count: 100 }] }), { status: 200 });
    const res = await fetchManagerBoard({ key: 'board-key', pin: '1234', supabaseUrl: 'https://example.supabase.co', publishableKey: 'pk' });
    assert.equal(res.operators[0].goodCount, 100);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('manager board SQL migration protects PIN table with RLS and checks both key and PIN', () => {
  const sql = fs.readFileSync(new URL('../supabase/migrations/20261205_manager_board.sql', import.meta.url), 'utf8');
  assert.match(sql, /create table if not exists public\.task_timing_manager_pins/i);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /revoke all on table public\.task_timing_manager_pins from anon, authenticated/i);
  assert.match(sql, /create or replace function public\.task_timing_manager_board/i);
  assert.match(sql, /errcode = '28000'/);
  assert.match(sql, /errcode = '28P01'/);
});
