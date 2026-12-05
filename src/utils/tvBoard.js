import { PublicBoardKeyError } from '../services/taskTimingRecords.js';

export const TV_REFRESH_MS = 60_000;
export const TV_NOTICE_ROTATE_MS = 15_000;
export const TV_NOTICE_HOLD_MS = 3_000;
export const TV_RELOAD_HOUR = 4;
export const TV_MILESTONES = [10000, 50000, 100000, 500000, 1000000];
const SCROLL_MS_PER_VIEWPORT = 14_000;

export const initialBoardState = { status: 'loading', data: null, lastSuccessAt: null, stale: false };

// A failed refresh keeps the last good board on screen; only a rejected key clears it.
export function reduceBoardState(state, event) {
  if (event.type === 'success') {
    return { status: 'ready', data: event.data, lastSuccessAt: event.at, stale: false };
  }
  if (event.error instanceof PublicBoardKeyError) {
    return { status: 'keyError', data: null, lastSuccessAt: null, stale: false };
  }
  if (state.data) return { ...state, status: 'ready', stale: true };
  return { ...state, status: 'connecting' };
}

export function getMilestoneProgress(cumulative) {
  const last = TV_MILESTONES[TV_MILESTONES.length - 1];
  const reached = TV_MILESTONES.filter(m => cumulative >= m);
  const allDone = cumulative >= last;
  const next = allDone ? last : TV_MILESTONES.find(m => m > cumulative);
  return {
    next,
    remaining: Math.max(0, next - cumulative),
    percent: allDone ? 100 : cumulative / next * 100,
    allDone,
    reached,
  };
}

export function nextNoticeIndex(current, count) {
  if (count <= 0) return 0;
  return (current + 1) % count;
}

export function getNoticeDisplayMs({ overflowPx, viewportPx }) {
  const scrollMs = overflowPx > 0 && viewportPx > 0 ? overflowPx / viewportPx * SCROLL_MS_PER_VIEWPORT : 0;
  return { scrollMs, totalMs: Math.max(TV_NOTICE_ROTATE_MS, scrollMs + TV_NOTICE_HOLD_MS * 2) };
}

export function msUntilNextReload(now, hour = TV_RELOAD_HOUR) {
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, 0, 0, 0);
  if (target <= now) target.setDate(target.getDate() + 1);
  return target - now;
}

const pad2 = n => String(n).padStart(2, '0');
export function formatClock(date) {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

// Today's defect rate in percent (one decimal), or null before anything is reported.
export function getDefectRate(goodCount, defectTotal) {
  const total = goodCount + defectTotal;
  if (!(total > 0)) return null;
  return Math.round(defectTotal / total * 1000) / 10;
}

// Average efficiency only once enough people have reported that no single person's figure shows through.
export const TV_EFFICIENCY_MIN_OPERATORS = 3;
export function getBoardEfficiency(avgEfficiency, operators) {
  if (!(operators >= TV_EFFICIENCY_MIN_OPERATORS) || !Number.isFinite(avgEfficiency)) return null;
  return Math.round(avgEfficiency);
}

// Manager mode auto-returns to the public floor board after 3 minutes of inactivity.
export const TV_MANAGER_IDLE_MS = 180_000;
export const TV_MANAGER_PIN_MAX_LENGTH = 6;
export const TV_MANAGER_STALE_REPORT_MINUTES = 90;

export function formatCountdown(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${pad2(seconds)}`;
}

export function getReportElapsedMinutes(lastReportTime, now = new Date()) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(lastReportTime ?? '').trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  const reportMinutes = hours * 60 + minutes;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const diff = nowMinutes - reportMinutes;
  return diff >= 0 ? diff : null;
}

export function formatElapsedMinutes(minutes) {
  if (minutes == null || !Number.isFinite(minutes) || minutes < 0) return '';
  if (minutes < 1) return '剛剛';
  if (minutes < 60) return `${Math.round(minutes)} 分鐘前`;
  const hours = Math.round((minutes / 60) * 10) / 10;
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)} 小時前`;
}

export function isManagerOperatorAlert(op) {
  return (op?.defectMissing ?? 0) > 0 || (op?.avgEfficiency != null && op.avgEfficiency < 90);
}

function alertPriority(op) {
  const hasMissing = (op?.defectMissing ?? 0) > 0;
  const isLowEff = op?.avgEfficiency != null && op.avgEfficiency < 90;
  if (hasMissing && isLowEff) return 3;
  if (hasMissing) return 2;
  if (isLowEff) return 1;
  return 0;
}

export function sortManagerOperators(operators, sortBy = 'alert') {
  const list = Array.isArray(operators) ? [...operators] : [];
  if (sortBy === 'alert') {
    return list.sort((a, b) => {
      const pDiff = alertPriority(b) - alertPriority(a);
      if (pDiff !== 0) return pDiff;
      if (b.defectMissing !== a.defectMissing) return b.defectMissing - a.defectMissing;
      if (alertPriority(a) > 0) {
        const aEff = a.avgEfficiency ?? Number.POSITIVE_INFINITY;
        const bEff = b.avgEfficiency ?? Number.POSITIVE_INFINITY;
        if (aEff !== bEff) return aEff - bEff;
      }
      return b.goodCount - a.goodCount;
    });
  }
  if (sortBy === 'efficiency') {
    return list.sort((a, b) => {
      const aVal = a.avgEfficiency ?? Number.POSITIVE_INFINITY;
      const bVal = b.avgEfficiency ?? Number.POSITIVE_INFINITY;
      if (aVal !== bVal) return aVal - bVal;
      return b.goodCount - a.goodCount;
    });
  }
  if (sortBy === 'defects') {
    return list.sort((a, b) => {
      if (b.defectTotal !== a.defectTotal) return b.defectTotal - a.defectTotal;
      if (b.defectMissing !== a.defectMissing) return b.defectMissing - a.defectMissing;
      return b.goodCount - a.goodCount;
    });
  }
  return list.sort((a, b) => {
    if (b.goodCount !== a.goodCount) return b.goodCount - a.goodCount;
    return String(a.operatorId).localeCompare(String(b.operatorId));
  });
}
