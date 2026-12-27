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
