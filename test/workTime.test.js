import test from 'node:test';
import assert from 'node:assert/strict';
import {
    calculateDuration,
    calculateDurationMinutes,
    countWeekdaysBetween,
    getDefaultWorkDate,
    isOvernightRange,
    summarizeLocalUploadReminder,
} from '../src/utils/workTime.js';

test('getDefaultWorkDate defaults to yesterday before 08:30 and today from 08:30', () => {
    assert.equal(getDefaultWorkDate(new Date(2026, 11, 27, 0, 30)), '2026-12-26');
    assert.equal(getDefaultWorkDate(new Date(2026, 11, 27, 8, 29)), '2026-12-26');
    assert.equal(getDefaultWorkDate(new Date(2026, 11, 27, 8, 30)), '2026-12-27');
    assert.equal(getDefaultWorkDate(new Date(2026, 11, 27, 20, 30)), '2026-12-27');
    // Handles month boundary cleanly (March 1 01:00 -> Feb 28)
    assert.equal(getDefaultWorkDate(new Date(2026, 2, 1, 1, 0)), '2026-02-28');
});

test('isOvernightRange detects overnight shifts accurately', () => {
    assert.equal(isOvernightRange('20:30', '00:30'), true);
    assert.equal(isOvernightRange('23:00', '08:00'), true);
    assert.equal(isOvernightRange('08:00', '12:00'), false);
    assert.equal(isOvernightRange('08:00', '08:00'), false);
    assert.equal(isOvernightRange('', '00:30'), false);
});

test('calculateDuration and calculateDurationMinutes handle overnight shifts', () => {
    assert.equal(calculateDurationMinutes('20:30', '00:30'), 240);
    assert.equal(calculateDuration('20:30', '00:30'), '04:00:00');
    assert.equal(calculateDurationMinutes('08:00', '12:00'), 240);
    assert.equal(calculateDuration('08:00', '12:00'), '04:00:00');
    assert.equal(calculateDurationMinutes('--:--', '00:30'), null);
});

test('countWeekdaysBetween skips Saturday and Sunday', () => {
    // Fri 2026-12-25 -> Mon 2026-12-28: only Sat & Sun in between -> 0 missed weekdays
    assert.equal(countWeekdaysBetween('2026-12-25', '2026-12-28'), 0);
    // Thu 2026-12-24 -> Mon 2026-12-28: Fri was missed -> 1 missed weekday
    assert.equal(countWeekdaysBetween('2026-12-24', '2026-12-28'), 1);
    // Tue 2026-12-22 -> Thu 2026-12-24: Wed was missed -> 1 missed weekday
    assert.equal(countWeekdaysBetween('2026-12-22', '2026-12-24'), 1);
    // Consecutive days -> 0 missed weekdays
    assert.equal(countWeekdaysBetween('2026-12-23', '2026-12-24'), 0);
});

test('summarizeLocalUploadReminder totals today hours and flags missed weekdays', () => {
    // Now is Thu 2026-12-24 14:00; last record was Tue 2026-12-22 (Wed missed)
    const gapSummary = summarizeLocalUploadReminder(
        [{ date: '2026/12/22', totalTime: '08:00:00' }],
        new Date(2026, 11, 24, 14, 0)
    );
    assert.equal(gapSummary.todayTotalMinutes, 0);
    assert.equal(gapSummary.missedWeekdays, 1);
    assert.equal(gapSummary.latestMonth, 12);
    assert.equal(gapSummary.latestDay, 22);

    // Partial day (3h 30m) + dual cavity split sums accurately
    const partialSummary = summarizeLocalUploadReminder(
        [
            { date: '2026/12/24', totalTime: '01:45:00' },
            { date: '2026/12/24', totalTime: '01:45:00' },
        ],
        new Date(2026, 11, 24, 14, 0)
    );
    assert.equal(partialSummary.todayTotalMinutes, 210);
    assert.equal(partialSummary.isTodayPartial, true);
    assert.equal(partialSummary.isTodayGoalMet, false);
    assert.equal(partialSummary.missedWeekdays, 0);
});
