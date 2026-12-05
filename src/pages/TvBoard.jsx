import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import usePublicBoard from '../hooks/usePublicBoard';
import useScreenWakeLock from '../hooks/useScreenWakeLock';
import useTvWeather from '../hooks/useTvWeather';
import { TV_RAIN_ALERT_PERCENT } from '../utils/tvWeather';
import { getDutyRosterEmployeeId, getWeeklyDutyRoster } from '../utils/dutyRoster';
import {
    formatClock,
    getBoardEfficiency,
    getDefectRate,
    getNoticeDisplayMs,
    nextNoticeIndex,
    TV_MANAGER_IDLE_MS,
    TV_NOTICE_HOLD_MS,
    TV_REFRESH_MS,
} from '../utils/tvBoard';
import { fetchManagerBoard, ManagerBoardPinError, PublicBoardKeyError } from '../services/taskTimingRecords';
import TvNews from '../components/TvNews';
import TvPinModal from '../components/TvPinModal';
import TvManagerView from '../components/TvManagerView';
import './tv-board.css';

const fmt = n => Number(n).toLocaleString('en-US');
const hhmm = d => (d ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '--:--');
const GAP = '\u3000';
const PREVIEW_MANAGER_PIN = '1234';
function minutesAgoHHMM(mins) {
    const d = new Date(Date.now() - mins * 60_000);
    return hhmm(d);
}
function getPreviewManagerOperators() {
    return [
        { operatorId: '26', operatorName: '林祐香', goodCount: 340, defectMissing: 0, defectDeform: 1, defectAppearance: 2, defectOther: 0, defectTotal: 3, recordCount: 3, avgEfficiency: 112, lastReportTime: minutesAgoHHMM(12), lastPartNumber: '55514-02340', lastProductName: '右前門飾板' },
        { operatorId: '16', operatorName: '何淑如', goodCount: 295, defectMissing: 4, defectDeform: 0, defectAppearance: 3, defectOther: 1, defectTotal: 8, recordCount: 2, avgEfficiency: 103, lastReportTime: minutesAgoHHMM(24), lastPartNumber: '53827-02280', lastProductName: '前輪弧護板 (R邊)' },
        { operatorId: '33', operatorName: '陳玉薇', goodCount: 260, defectMissing: 0, defectDeform: 1, defectAppearance: 4, defectOther: 0, defectTotal: 5, recordCount: 2, avgEfficiency: 96, lastReportTime: minutesAgoHHMM(40), lastPartNumber: '53828-02280', lastProductName: '前輪弧護板 (L邊)' },
        { operatorId: '21', operatorName: '楊淑婷', goodCount: 190, defectMissing: 2, defectDeform: 1, defectAppearance: 2, defectOther: 1, defectTotal: 6, recordCount: 2, avgEfficiency: 84, lastReportTime: minutesAgoHHMM(55), lastPartNumber: '67610-02510', lastProductName: '中控台側蓋' },
        { operatorId: '77', operatorName: '阿里', goodCount: 155, defectMissing: 0, defectDeform: 0, defectAppearance: 1, defectOther: 0, defectTotal: 1, recordCount: 1, avgEfficiency: 106, lastReportTime: minutesAgoHHMM(115), lastPartNumber: '55514-02340', lastProductName: '右前門飾板' },
    ];
}

// Development-only fixtures (#/tv?preview=two|long|none|stale|key|connecting), mirroring tv-board-preview.html.
const PREVIEW_NOTICES = {
    two: [
        { zh: '組裝前請確認卡扣完整。\n發現缺料請先隔離，並通知領班。', vi: 'Trước khi lắp ráp, hãy kiểm tra ngàm cài còn nguyên vẹn.\nNếu thiếu liệu, hãy tách riêng và báo tổ trưởng.', id: 'Sebelum perakitan, periksa keutuhan kait pengunci.\nJika kurang bahan, pisahkan dan laporkan ke kepala regu.' },
        { zh: '下班前請清潔工作桌，並將工具歸位。', vi: '', id: 'Sebelum pulang, bersihkan meja kerja dan kembalikan alat ke tempatnya.' },
    ],
    long: [
        { zh: '本週五（11/27）下午 3 點全廠消防演練。\n聽到警報後請放下手邊工作，依疏散路線至停車場集合。\n請勿搭乘電梯，並協助身旁同事。\n各組組長請於集合後清點人數並回報。\n演練約 30 分鐘，結束後依廣播返回工作崗位。', vi: 'Thứ Sáu (27/11) lúc 3 giờ chiều có diễn tập phòng cháy toàn nhà máy.\nKhi nghe chuông báo, hãy dừng công việc và đi theo lối thoát hiểm đến bãi đỗ xe.\nKhông sử dụng thang máy, hãy giúp đỡ đồng nghiệp bên cạnh.\nTổ trưởng điểm danh và báo cáo sau khi tập trung.', id: 'Jumat (27/11) pukul 15.00 ada latihan kebakaran di seluruh pabrik.\nSaat mendengar alarm, hentikan pekerjaan dan ikuti jalur evakuasi ke tempat parkir.\nJangan gunakan lift, bantu rekan di sebelah Anda.\nKepala regu menghitung anggota dan melapor setelah berkumpul.' },
    ],
};
function previewState(mode) {
    if (mode === 'key') return { status: 'keyError', data: null, lastSuccessAt: null, stale: false };
    if (mode === 'connecting') return { status: 'connecting', data: null, lastSuccessAt: null, stale: false };
    const data = {
        today: '', todayGoodCount: 1240, todayOperators: 5, avgEfficiency: 102, todayRecordCount: 8,
        todayDefects: { missing: 6, deform: 3, appearance: 12, other: 2 },
        notices: PREVIEW_NOTICES[mode] ?? (mode === 'none' ? [] : PREVIEW_NOTICES.two),
    };
    return { status: 'ready', data, lastSuccessAt: new Date(Date.now() - 4 * 60_000), stale: mode === 'stale' };
}

const MISSING_FLASH_MS = 10_000;

// The critical defect cell. When missing parts appear it turns into a red box with the action to take,
// and flashes for 10 s each time the count rises.
function MissingCell({ count, zh, vi, id }) {
    const cellRef = useRef(null);
    const previous = useRef(0);
    const flashUntil = useRef(0);
    useEffect(() => {
        if (count > previous.current) flashUntil.current = Date.now() + MISSING_FLASH_MS;
        previous.current = count;
        const cell = cellRef.current;
        const remaining = flashUntil.current - Date.now();
        if (!cell || remaining <= 0) return undefined;
        cell.classList.add('flash');
        const timer = setTimeout(() => cell.classList.remove('flash'), remaining);
        return () => { clearTimeout(timer); cell.classList.remove('flash'); };
    }, [count]);
    const key = 'tv_defect_missing';
    const alerting = count > 0;
    return (
        <div className={`cell key-defect ${alerting ? 'alerting' : ''}`} ref={cellRef} role={alerting ? 'alert' : undefined}>
            <div className={`v ${alerting ? 'hot' : ''}`}>{fmt(count)}</div>
            <div className="k">{zh(key)}<em><span>{vi(key)}</span><span>{id(key)}</span></em></div>
        </div>
    );
}

function useNow(intervalMs) {
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const timer = setInterval(() => setNow(new Date()), intervalMs);
        return () => clearInterval(timer);
    }, [intervalMs]);
    return now;
}

// Ticks every second on its own so the rest of the board does not redraw each second.
function Clock({ zh }) {
    const now = useNow(1_000);
    return (
        <span className="clock">
            {now.getMonth() + 1} 月 {now.getDate()} 日{GAP}{zh('tv_weekday', { day: zh(`tv_day_${now.getDay()}`) })}{GAP}{formatClock(now)}
        </span>
    );
}

function Eyebrow({ label, children }) {
    return <div className="eyebrow"><span>{label.zh}<em>{label.sub}</em></span>{children}</div>;
}

function NoticePanel({ notices, label }) {
    const [index, setIndex] = useState(0);
    const [cycle, setCycle] = useState(0);
    const bodyRef = useRef(null);
    const scrollRef = useRef(null);
    const barRef = useRef(null);
    const current = index < notices.length ? index : 0;
    const contentKey = JSON.stringify(notices);

    useEffect(() => {
        const body = bodyRef.current, scroll = scrollRef.current, bar = barRef.current;
        if (!body || !scroll) return undefined;
        const viewportPx = body.clientHeight * 0.88;
        const overflowPx = Math.max(0, scroll.scrollHeight - viewportPx);
        const { scrollMs, totalMs } = getNoticeDisplayMs({ overflowPx, viewportPx: body.clientHeight });
        scroll.style.transition = 'none';
        scroll.style.transform = 'translateY(0)';
        if (bar) { bar.style.transition = 'none'; bar.style.width = '0'; }
        const timers = [];
        const frame = requestAnimationFrame(() => requestAnimationFrame(() => {
            if (bar) { bar.style.transition = `width ${totalMs}ms linear`; bar.style.width = '100%'; }
            if (overflowPx > 0) {
                timers.push(setTimeout(() => {
                    scroll.style.transition = `transform ${scrollMs}ms linear`;
                    scroll.style.transform = `translateY(-${overflowPx}px)`;
                }, TV_NOTICE_HOLD_MS));
            }
        }));
        timers.push(setTimeout(() => {
            setIndex(nextNoticeIndex(current, notices.length));
            setCycle(c => c + 1);
        }, totalMs));
        return () => { cancelAnimationFrame(frame); timers.forEach(clearTimeout); };
    }, [current, cycle, contentKey, notices.length]);

    const notice = notices[current];
    return (
        <section className="notice">
            <Eyebrow label={label}>{notices.length > 1 && <span className="pg">{current + 1} / {notices.length}</span>}</Eyebrow>
            <div className="notice-body" ref={bodyRef}>
                <div ref={scrollRef}>
                    <div className="zh">{notice.zh}</div>
                    {notice.vi && <div className="tr"><b>TIẾNG VIỆT</b>{notice.vi}</div>}
                    {notice.id && <div className="tr"><b>BAHASA INDONESIA</b>{notice.id}</div>}
                </div>
            </div>
            <div className="ticks">
                {notices.map((n, j) => (
                    // Keyed by cycle so every rotation starts from fresh ticks (no leftover inline width).
                    <span key={`${cycle}-${j}`} className={j < current ? 'done' : ''}><b ref={j === current ? barRef : undefined} /></span>
                ))}
            </div>
        </section>
    );
}

export default function TvBoard() {
    const [params] = useSearchParams();
    const boardKey = params.get('key') ?? '';
    const preview = import.meta.env.DEV ? params.get('preview') : null;
    const live = usePublicBoard(boardKey, { disabled: Boolean(preview) });
    const previewMissing = preview ? params.get('missing') : null;
    const state = useMemo(() => {
        if (!preview) return live;
        const s = previewState(preview);
        if (s.data && previewMissing != null) s.data.todayDefects.missing = Number(previewMissing) || 0;
        return s;
    }, [preview, previewMissing, live]);
    const now = useNow(10_000);
    useScreenWakeLock();
    const liveWeather = useTvWeather();
    // Dev-only override for checking the rain colour: #/tv?preview=two&temp=31&rain=70
    const weather = preview && params.get('rain') != null
        ? { temp: Number(params.get('temp') ?? 30), rain: Number(params.get('rain')) }
        : liveWeather;

    const [pinModalOpen, setPinModalOpen] = useState(false);
    const [pinLoading, setPinLoading] = useState(false);
    const [pinError, setPinError] = useState('');
    const [managerSession, setManagerSession] = useState(() => (
        preview === 'manager'
            ? { pin: PREVIEW_MANAGER_PIN, operators: getPreviewManagerOperators(), lastSuccessAt: new Date(), stale: false }
            : null
    ));
    const idleDeadlineRef = useRef(0);
    const lastMoveResetRef = useRef(0);
    const [remainingMs, setRemainingMs] = useState(TV_MANAGER_IDLE_MS);

    const exitManagerMode = useCallback(() => {
        setManagerSession(null);
        setPinModalOpen(false);
        setPinError('');
    }, []);

    const resetIdleTimer = useCallback(() => {
        idleDeadlineRef.current = Date.now() + TV_MANAGER_IDLE_MS;
        setRemainingMs(TV_MANAGER_IDLE_MS);
    }, []);

    const openPinModal = useCallback(() => {
        setPinError('');
        setPinModalOpen(true);
    }, []);

    const closePinModal = useCallback(() => {
        if (pinLoading) return;
        setPinModalOpen(false);
        setPinError('');
    }, [pinLoading]);

    const handlePinSubmit = useCallback(async (pin) => {
        setPinLoading(true);
        setPinError('');
        try {
            if (preview) {
                if (pin !== PREVIEW_MANAGER_PIN) {
                    setPinError('PIN 碼錯誤，請重試（預覽模式為 1234）');
                    return;
                }
                setManagerSession({ pin, operators: getPreviewManagerOperators(), lastSuccessAt: new Date(), stale: false });
                setPinModalOpen(false);
                resetIdleTimer();
                return;
            }
            const result = await fetchManagerBoard({ key: boardKey, pin });
            setManagerSession({ pin, operators: result.operators, lastSuccessAt: new Date(), stale: false });
            setPinModalOpen(false);
            resetIdleTimer();
        } catch (error) {
            if (error instanceof ManagerBoardPinError) {
                setPinError('PIN 碼錯誤，請重試');
            } else if (error instanceof PublicBoardKeyError) {
                setPinError('看板密鑰失效，請重新整理頁面');
            } else {
                setPinError('無法連線取得資料，請稍後再試');
            }
        } finally {
            setPinLoading(false);
        }
    }, [boardKey, preview, resetIdleTimer]);

    // Auto-close the PIN dialog if left idle for 30 seconds on the floor TV.
    useEffect(() => {
        if (!pinModalOpen) return undefined;
        const timer = setTimeout(() => {
            setPinModalOpen(false);
            setPinError('');
        }, 30_000);
        return () => clearTimeout(timer);
    }, [pinModalOpen]);

    // Refresh manager operator breakdown every minute while manager mode is open.
    const managerPin = managerSession?.pin ?? null;
    useEffect(() => {
        if (!managerPin || preview) return undefined;
        let controller = null;
        const refresh = async () => {
            controller?.abort();
            controller = new AbortController();
            try {
                const result = await fetchManagerBoard({ key: boardKey, pin: managerPin, signal: controller.signal });
                if (!controller.signal.aborted) {
                    setManagerSession(prev => (prev ? { ...prev, operators: result.operators, lastSuccessAt: new Date(), stale: false } : null));
                }
            } catch (error) {
                if (controller.signal.aborted) return;
                if (error instanceof ManagerBoardPinError || error instanceof PublicBoardKeyError) {
                    exitManagerMode();
                } else {
                    setManagerSession(prev => (prev ? { ...prev, stale: true } : null));
                }
            }
        };
        const interval = setInterval(refresh, TV_REFRESH_MS);
        return () => {
            clearInterval(interval);
            controller?.abort();
        };
    }, [managerPin, boardKey, preview, exitManagerMode]);

    // Auto-return to the floor TV board after 3 minutes without interaction.
    useEffect(() => {
        if (!managerPin) return undefined;
        resetIdleTimer();
        const onActivity = () => resetIdleTimer();
        const onMouseMove = () => {
            const nowMs = Date.now();
            if (nowMs - lastMoveResetRef.current >= 1_000) {
                lastMoveResetRef.current = nowMs;
                resetIdleTimer();
            }
        };
        window.addEventListener('pointerdown', onActivity);
        window.addEventListener('touchstart', onActivity, { passive: true });
        window.addEventListener('wheel', onActivity, { passive: true });
        window.addEventListener('keydown', onActivity);
        window.addEventListener('mousemove', onMouseMove, { passive: true });

        const tick = setInterval(() => {
            const left = idleDeadlineRef.current - Date.now();
            if (left <= 0) {
                exitManagerMode();
            } else {
                setRemainingMs(left);
            }
        }, 1_000);

        return () => {
            clearInterval(tick);
            window.removeEventListener('pointerdown', onActivity);
            window.removeEventListener('touchstart', onActivity);
            window.removeEventListener('wheel', onActivity);
            window.removeEventListener('keydown', onActivity);
            window.removeEventListener('mousemove', onMouseMove);
        };
    }, [managerPin, resetIdleTimer, exitManagerMode]);

    const { i18n } = useTranslation();
    const zh = i18n.getFixedT('zh'), vi = i18n.getFixedT('vi'), id = i18n.getFixedT('id');
    const L = (key, opts) => ({ zh: zh(key, opts), sub: `${vi(key, opts)} · ${id(key, opts)}` });

    if (state.status === 'keyError' || !state.data) {
        const isKeyError = state.status === 'keyError';
        const key = isKeyError ? 'tv_key_error' : 'tv_connecting';
        return (
            <div className="tv-root"><div className="stage"><div className="message">
                <p className={`big ${isKeyError ? 'hot' : ''}`}>{zh(key)}</p>
                <p className="small">{vi(key)}</p>
                <p className="small">{id(key)}</p>
            </div></div></div>
        );
    }

    const { data, stale, lastSuccessAt } = state;
    const isInteractive = Boolean(pinModalOpen || managerSession);
    const hasNotices = data.notices.length > 0;
    const d = data.todayDefects;
    const defectTotal = d.missing + d.deform + d.appearance + d.other;
    const efficiency = getBoardEfficiency(data.avgEfficiency, data.todayOperators);
    const defectRate = getDefectRate(data.todayGoodCount, defectTotal);
    const roster = getWeeklyDutyRoster(now);
    const time = hhmm(lastSuccessAt);

    const person = (name, sideKey) => {
        const number = getDutyRosterEmployeeId(name);
        return (
            <div>
                <div className="n">{name}{number && <small>#{number}</small>}</div>
                <div className="k">{zh(sideKey)} · {zh('tv_duty_next')} {roster.next[sideKey === 'tv_duty_women' ? 'women' : 'men']}</div>
            </div>
        );
    };
    const cell = (value, key) => (
        <div className="cell"><div className="v">{fmt(value)}</div><div className="k">{zh(key)}<em><span>{vi(key)}</span><span>{id(key)}</span></em></div></div>
    );
    const kpi = (value, unit, key) => (
        <div className="kpi"><div className="v">{value}<small>{unit}</small></div><div className="k">{zh(key)}<em>{vi(key)} · {id(key)}</em></div></div>
    );

    return (
        <div className={`tv-root ${isInteractive ? 'interactive' : ''}`}><div className="stage">
            {managerSession ? (
                <TvManagerView
                    clock={<Clock zh={zh} />}
                    now={now}
                    summary={data}
                    operators={managerSession.operators}
                    remainingMs={remainingMs}
                    stale={managerSession.stale || stale}
                    lastUpdatedText={hhmm(managerSession.lastSuccessAt)}
                    onExit={exitManagerMode}
                />
            ) : (
                <div className={`screen ${hasNotices ? 'with-notice' : 'no-notice'}`}>
                    <div className="top">
                        <button type="button" className="brand brand-trigger" onClick={openPinModal} title="點擊切換管理者看板">
                            {zh('tv_brand')}
                        </button>
                        <Clock zh={zh} />
                        {stale
                            ? <span className="live stale"><i />{zh('tv_stale', { time })}</span>
                            : weather && (
                                <span className="weather">
                                    {weather.temp}°
                                    <span className={weather.rain >= TV_RAIN_ALERT_PERCENT ? 'wet' : ''}>{zh('tv_rain')} {weather.rain}%</span>
                                </span>
                            )}
                    </div>

                    <div className="main">
                        {hasNotices && <NoticePanel notices={data.notices} label={L('tv_notice')} />}
                        <section className="output">
                            <Eyebrow label={L('tv_today_output')} />
                            <div className="hero">{fmt(data.todayGoodCount)}<small>{zh('tv_unit_pcs')}</small></div>
                            <div className="kpis">
                                {kpi(fmt(data.todayOperators), zh('tv_unit_people'), 'tv_operators')}
                                {kpi(efficiency ?? '—', efficiency == null ? '' : '%', 'tv_efficiency')}
                                {kpi(defectRate ?? '—', defectRate == null ? '' : '%', 'tv_defect_rate')}
                            </div>
                        </section>
                    </div>

                    <div className="strip">
                        <div>
                            <Eyebrow label={L('tv_defects')}>
                                {d.missing > 0 && <span className="missing-action">{zh('tv_defect_missing')}：{zh('tv_missing_action')}<em>{vi('tv_missing_action')} · {id('tv_missing_action')}</em></span>}
                            </Eyebrow>
                            <div className="row">
                                <MissingCell count={d.missing} zh={zh} vi={vi} id={id} />
                                <span className="divider" />
                                {cell(d.deform, 'tv_defect_deform')}
                                {cell(d.appearance, 'tv_defect_appearance')}
                                {cell(d.other, 'tv_defect_other')}
                                <span className="divider" />
                                {cell(defectTotal, 'tv_defect_total')}
                            </div>
                        </div>
                        <div className="duty">
                            <Eyebrow label={L('tv_duty')} />
                            <div className="row">
                                {person(roster.current.women, 'tv_duty_women')}
                                <span className="divider" />
                                {person(roster.current.men, 'tv_duty_men')}
                            </div>
                        </div>
                    </div>
                    <TvNews preview={Boolean(preview) && params.get('news') !== 'off'} />
                </div>
            )}

            {pinModalOpen && (
                <TvPinModal
                    onSubmit={handlePinSubmit}
                    onClose={closePinModal}
                    error={pinError}
                    loading={pinLoading}
                />
            )}
        </div></div>
    );
}
