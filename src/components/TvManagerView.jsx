import { useMemo, useState } from 'react';
import {
    formatCountdown,
    formatElapsedMinutes,
    getDefectRate,
    getReportElapsedMinutes,
    isManagerOperatorAlert,
    sortManagerOperators,
    TV_MANAGER_STALE_REPORT_MINUTES,
} from '../utils/tvBoard';

const fmt = n => Number(n).toLocaleString('en-US');

const SORT_OPTIONS = [
    { id: 'alert', label: '異常優先' },
    { id: 'good', label: '產量高 → 低' },
    { id: 'efficiency', label: '達成率低 → 高' },
    { id: 'defects', label: '不良高 → 低' },
];

function efficiencyTone(value) {
    if (value == null) return '';
    if (value < 90) return 'low';
    if (value < 100) return 'warn';
    return 'good';
}

export default function TvManagerView({
    clock,
    now,
    summary,
    operators,
    remainingMs,
    stale,
    lastUpdatedText,
    onExit,
}) {
    const [sortBy, setSortBy] = useState('alert');
    const sorted = useMemo(() => sortManagerOperators(operators, sortBy), [operators, sortBy]);
    const alertCount = useMemo(() => operators.filter(isManagerOperatorAlert).length, [operators]);

    const defectTotal = summary.todayDefects.missing + summary.todayDefects.deform + summary.todayDefects.appearance + summary.todayDefects.other;
    const defectRate = getDefectRate(summary.todayGoodCount, defectTotal);
    const avgEff = summary.todayOperators > 0 && Number.isFinite(summary.avgEfficiency) && summary.avgEfficiency > 0
        ? `${Math.round(summary.avgEfficiency)}%`
        : '—';

    return (
        <div className="screen manager-screen">
            <div className="top manager-top">
                <div className="manager-brand-wrap">
                    <span className="brand">管理者看板</span>
                    <span className="manager-badge">今日作業員明細</span>
                    {stale && <span className="manager-stale">連線中斷 · {lastUpdatedText} 的資料</span>}
                </div>
                {clock}
                <div className="manager-actions">
                    <span className="manager-countdown">{formatCountdown(remainingMs)} 後自動返回</span>
                    <button type="button" className="tv-btn-exit" onClick={onExit}>返回現場看板</button>
                </div>
            </div>

            <div className="manager-summary">
                <div className="m-stat">
                    <span className="m-k">今日良品</span>
                    <span className="m-v">{fmt(summary.todayGoodCount)}<small>件</small></span>
                </div>
                <div className="m-stat">
                    <span className="m-k">上線人數</span>
                    <span className="m-v">{fmt(summary.todayOperators)}<small>人</small></span>
                </div>
                <div className="m-stat">
                    <span className="m-k">整體達成率</span>
                    <span className="m-v">{avgEff}</span>
                </div>
                <div className="m-stat">
                    <span className="m-k">今日不良</span>
                    <span className={`m-v ${defectTotal > 0 ? 'warn' : ''}`}>
                        {fmt(defectTotal)}<small>件{defectRate != null ? ` (${defectRate}%)` : ''}</small>
                    </span>
                </div>
                <div className="m-stat">
                    <span className="m-k">成型缺料</span>
                    <span className={`m-v ${summary.todayDefects.missing > 0 ? 'hot' : ''}`}>
                        {fmt(summary.todayDefects.missing)}<small>件</small>
                    </span>
                </div>
            </div>

            <div className="manager-toolbar">
                <div className="manager-sort">
                    <span className="manager-sort-label">排序：</span>
                    {SORT_OPTIONS.map(opt => (
                        <button
                            key={opt.id}
                            type="button"
                            className={`tv-sort-btn ${sortBy === opt.id ? 'active' : ''}`}
                            onClick={() => setSortBy(opt.id)}
                        >
                            {opt.label}
                            {opt.id === 'alert' && alertCount > 0 && <span className="sort-count">{alertCount}</span>}
                        </button>
                    ))}
                </div>
                <div className="manager-meta">共 {sorted.length} 位作業員 · 點擊或滑動可重置倒數</div>
            </div>

            <div className="manager-table-wrap">
                {sorted.length === 0 ? (
                    <div className="manager-empty">今日尚無作業員上傳紀錄</div>
                ) : (
                    <table className="manager-table">
                        <colgroup>
                            <col className="col-op" />
                            <col className="col-good" />
                            <col className="col-defect" />
                            <col className="col-eff" />
                            <col className="col-count" />
                            <col className="col-time" />
                            <col className="col-part" />
                        </colgroup>
                        <thead>
                            <tr>
                                <th>作業員</th>
                                <th className="num">良品數</th>
                                <th className="num">不良數</th>
                                <th className="num">達成率</th>
                                <th className="num">筆數</th>
                                <th>最後回報</th>
                                <th>最新品番</th>
                            </tr>
                        </thead>
                        <tbody>
                            {sorted.map(op => {
                                const opDefectRate = getDefectRate(op.goodCount, op.defectTotal);
                                const effTone = efficiencyTone(op.avgEfficiency);
                                const hasAlert = isManagerOperatorAlert(op);
                                const elapsed = getReportElapsedMinutes(op.lastReportTime, now);
                                const elapsedText = formatElapsedMinutes(elapsed);
                                const isStaleReport = elapsed != null && elapsed >= TV_MANAGER_STALE_REPORT_MINUTES;
                                return (
                                    <tr key={`${op.operatorId}-${op.operatorName}`} className={hasAlert ? 'row-alert' : ''}>
                                        <td className="op-name">
                                            <span>{op.operatorName}</span>
                                            {op.operatorId && <small>#{op.operatorId}</small>}
                                        </td>
                                        <td className="num strong">{fmt(op.goodCount)}</td>
                                        <td className="num defect-cell">
                                            <div className="defect-main">
                                                <span className={op.defectTotal > 0 ? 'defect-num' : ''}>{fmt(op.defectTotal)}</span>
                                                {opDefectRate != null && op.defectTotal > 0 && (
                                                    <small className="sub-note"> ({opDefectRate}%)</small>
                                                )}
                                            </div>
                                            {op.defectMissing > 0 && (
                                                <div className="defect-tags">
                                                    <span className="missing-tag">缺料 {fmt(op.defectMissing)}</span>
                                                </div>
                                            )}
                                        </td>
                                        <td className={`num eff ${effTone}`}>
                                            {op.avgEfficiency != null ? `${Math.round(op.avgEfficiency)}%` : '—'}
                                        </td>
                                        <td className="num muted">{fmt(op.recordCount)}</td>
                                        <td className="time">
                                            <span className="time-main">{op.lastReportTime || '—'}</span>
                                            {elapsedText && (
                                                <small className={`time-elapsed ${isStaleReport ? 'stale' : ''}`}>{elapsedText}</small>
                                            )}
                                        </td>
                                        <td className="part">
                                            <span className="part-no">{op.lastPartNumber || '—'}</span>
                                            {op.lastProductName && <small className="part-name">{op.lastProductName}</small>}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                )}
            </div>
        </div>
    );
}
