export const SHIFT_CUTOFF_HOUR = 8;
export const SHIFT_CUTOFF_MINUTE = 30;

const parseTimeMinutes = (timeStr) => {
    if (typeof timeStr !== 'string') return null;
    const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
        return null;
    }
    return hours * 60 + minutes;
};

// 夜班 08:00 下班，08:30 前打開填表時預設歸屬前一天工作日
export const getDefaultWorkDate = (now = new Date()) => {
    const workDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    if (currentMinutes < SHIFT_CUTOFF_HOUR * 60 + SHIFT_CUTOFF_MINUTE) {
        workDay.setDate(workDay.getDate() - 1);
    }
    return `${workDay.getFullYear()}-${String(workDay.getMonth() + 1).padStart(2, '0')}-${String(workDay.getDate()).padStart(2, '0')}`;
};

export const isOvernightRange = (start, end) => {
    const startMins = parseTimeMinutes(start);
    const endMins = parseTimeMinutes(end);
    if (startMins === null || endMins === null) return false;
    return endMins < startMins;
};

export const calculateDurationMinutes = (start, end) => {
    const startMins = parseTimeMinutes(start);
    const endMins = parseTimeMinutes(end);
    if (startMins === null || endMins === null) return null;
    let diffMins = endMins - startMins;
    if (diffMins < 0) diffMins += 24 * 60;
    return diffMins;
};

export const calculateDuration = (start, end) => {
    const diffMins = calculateDurationMinutes(start, end);
    if (diffMins === null) return '';
    const hours = Math.floor(diffMins / 60);
    const mins = diffMins % 60;
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:00`;
};

export const DAILY_GOAL_MINUTES = 7 * 60;

const parseDurationSeconds = (record) => {
    const totalTime = typeof record?.totalTime === 'string' ? record.totalTime.trim() : '';
    const match = totalTime.match(/^(\d{1,2}):(\d{2}):(\d{2})$/);
    if (match) {
        return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
    }
    const mins = calculateDurationMinutes(record?.startTime, record?.endTime);
    return mins !== null ? mins * 60 : 0;
};

export const normalizeWorkDateYmd = (value) => {
    if (typeof value !== 'string') return null;
    const match = value.trim().match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
    if (!match) return null;
    return `${match[1]}-${String(Number(match[2])).padStart(2, '0')}-${String(Number(match[3])).padStart(2, '0')}`;
};

const getRecordWorkDateYmd = (record) => {
    const fromField = normalizeWorkDateYmd(record?.workDate) || normalizeWorkDateYmd(record?.date);
    if (fromField) return fromField;
    const ts = Number(record?.submitTimestamp);
    if (Number.isFinite(ts) && ts > 0) return getDefaultWorkDate(new Date(ts));
    return null;
};

// 計算 olderYmd（不含）到 newerYmd（不含）之間有幾個平日（週一～週五）
export const countWeekdaysBetween = (olderYmd, newerYmd) => {
    if (!olderYmd || !newerYmd || olderYmd >= newerYmd) return 0;
    const [oy, om, od] = olderYmd.split('-').map(Number);
    const [ny, nm, nd] = newerYmd.split('-').map(Number);
    const cursor = new Date(oy, om - 1, od);
    const end = new Date(ny, nm - 1, nd);
    let weekdays = 0;
    cursor.setDate(cursor.getDate() + 1);
    while (cursor < end) {
        const day = cursor.getDay();
        if (day !== 0 && day !== 6) weekdays += 1;
        cursor.setDate(cursor.getDate() + 1);
    }
    return weekdays;
};

export const summarizeLocalUploadReminder = (records, now = new Date()) => {
    const currentWorkDate = getDefaultWorkDate(now);
    const list = Array.isArray(records) ? records : [];

    let todayTotalSeconds = 0;
    let todayRecordCount = 0;
    let latestWorkDate = null;

    for (const record of list) {
        const workDate = getRecordWorkDateYmd(record);
        if (!workDate) continue;
        if (!latestWorkDate || workDate > latestWorkDate) {
            latestWorkDate = workDate;
        }
        if (workDate === currentWorkDate) {
            todayTotalSeconds += parseDurationSeconds(record);
            todayRecordCount += 1;
        }
    }

    const todayTotalMinutes = Math.round(todayTotalSeconds / 60);
    const missedWeekdays = latestWorkDate && latestWorkDate < currentWorkDate
        ? countWeekdaysBetween(latestWorkDate, currentWorkDate)
        : 0;
    const latestParts = latestWorkDate ? latestWorkDate.split('-').map(Number) : null;

    return {
        currentWorkDate,
        todayTotalMinutes,
        todayRecordCount,
        isTodayGoalMet: todayTotalMinutes >= DAILY_GOAL_MINUTES,
        isTodayPartial: todayTotalMinutes > 0 && todayTotalMinutes < DAILY_GOAL_MINUTES,
        latestWorkDate,
        latestMonth: latestParts ? latestParts[1] : null,
        latestDay: latestParts ? latestParts[2] : null,
        missedWeekdays,
    };
};
