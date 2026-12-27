import test from 'node:test';
import assert from 'node:assert/strict';
import {
    calculateDuration,
    calculateDurationMinutes,
    getDefaultWorkDate,
    isOvernightRange,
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
