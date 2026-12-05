import { useEffect, useState } from 'react';
import { TV_MANAGER_PIN_MAX_LENGTH } from '../utils/tvBoard';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'];

export default function TvPinModal({ onSubmit, onClose, error, loading }) {
    const [pin, setPin] = useState('');

    useEffect(() => {
        if (error) setPin('');
    }, [error]);

    const appendDigit = (digit) => {
        if (loading) return;
        setPin(prev => (prev.length < TV_MANAGER_PIN_MAX_LENGTH ? prev + digit : prev));
    };

    const handleKey = (key) => {
        if (loading) return;
        if (key === 'clear') {
            setPin('');
            return;
        }
        if (key === 'back') {
            setPin(prev => prev.slice(0, -1));
            return;
        }
        appendDigit(key);
    };

    const handleConfirm = () => {
        if (loading || !pin) return;
        onSubmit(pin);
    };

    useEffect(() => {
        const onKeyDown = (event) => {
            if (event.key === 'Escape') {
                onClose();
            } else if (event.key === 'Backspace') {
                setPin(prev => prev.slice(0, -1));
            } else if (event.key === 'Enter' && pin) {
                onSubmit(pin);
            } else if (/^\d$/.test(event.key)) {
                setPin(prev => (prev.length < TV_MANAGER_PIN_MAX_LENGTH ? prev + event.key : prev));
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [pin, onClose, onSubmit]);

    return (
        <div className="tv-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="管理者模式驗證">
            <div className="tv-pin-modal" onClick={(e) => e.stopPropagation()}>
                <div className="tv-pin-header">
                    <div>
                        <div className="tv-pin-title">切換管理者看板</div>
                        <div className="tv-pin-sub">請輸入管理者 PIN 碼</div>
                    </div>
                    <button type="button" className="tv-btn-ghost" onClick={onClose} disabled={loading}>取消</button>
                </div>

                <div className="tv-pin-dots" aria-live="polite">
                    {Array.from({ length: TV_MANAGER_PIN_MAX_LENGTH }).map((_, i) => (
                        <span key={i} className={`tv-pin-dot ${i < pin.length ? 'filled' : ''}`} />
                    ))}
                </div>

                <div className={`tv-pin-error ${error ? 'show' : ''}`} role="alert">
                    {error || '\u00A0'}
                </div>

                <div className="tv-pin-pad">
                    {KEYS.map(key => {
                        const label = key === 'clear' ? '清除' : key === 'back' ? '⌫' : key;
                        return (
                            <button
                                key={key}
                                type="button"
                                className={`tv-pin-key ${key === 'clear' || key === 'back' ? 'util' : ''}`}
                                onClick={() => handleKey(key)}
                                disabled={loading}
                            >
                                {label}
                            </button>
                        );
                    })}
                </div>

                <button
                    type="button"
                    className="tv-pin-confirm"
                    onClick={handleConfirm}
                    disabled={loading || pin.length === 0}
                >
                    {loading ? '驗證中…' : '進入管理者看板'}
                </button>
            </div>
        </div>
    );
}
