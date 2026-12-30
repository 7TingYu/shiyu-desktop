import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import { Icon } from './components/Icons';
import { playAlarm } from './sound';
import type { AlertPayload, ThemeSetting } from './types';
import { cx, errorMessage } from './utils';

function applyTheme(theme: ThemeSetting) {
  const resolved =
    theme === 'system' ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme;
  document.documentElement.dataset.theme = resolved;
}

export function AlertPopup() {
  const [alert, setAlert] = useState<AlertPayload | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lastIdRef = useRef<number | null>(null);
  const themeRef = useRef<ThemeSetting>('system');

  const close = useCallback(() => {
    void api.alert.close().catch(() => undefined);
  }, []);

  useEffect(() => {
    document.body.classList.add('alert-window');
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onMediaChange = () => {
      if (themeRef.current === 'system') applyTheme('system');
    };
    media.addEventListener('change', onMediaChange);

    const handleShow = (payload: AlertPayload | null) => {
      if (!payload || lastIdRef.current === payload.id) return;
      lastIdRef.current = payload.id;
      themeRef.current = payload.theme || 'system';
      applyTheme(payload.theme || 'system');
      setAlert(payload);
      setError('');
      setBusy(false);
      if (payload.sound_enabled && payload.sound_name) {
        playAlarm(payload.sound_name, 3);
      }
    };

    const off = api.events.onAlertShow(handleShow);
    const checkCurrent = () => {
      void api.alert
        .current()
        .then((payload) => {
          if (payload) handleShow(payload);
        })
        .catch(() => undefined);
    };
    checkCurrent();
    const retry = window.setTimeout(() => {
      if (lastIdRef.current === null) checkCurrent();
    }, 260);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      off();
      window.clearTimeout(retry);
      window.removeEventListener('keydown', onKeyDown);
      media.removeEventListener('change', onMediaChange);
    };
  }, [close]);

  if (!alert) return null;

  const isBreak = alert.kind === 'break-completed';
  const breakLabel = alert.break_label || '短休';
  const breakMinutes = alert.break_minutes || 0;

  const act = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const openMain = (tab: 'today' | 'focus') => {
    void act(() => api.alert.openMain({ tab }));
  };

  const startBreak = () => {
    if (!alert.break_type) return;
    void act(async () => {
      await api.focus.startBreak(alert.break_type as 'short' | 'long');
      await api.alert.close().catch(() => undefined);
    });
  };

  const snooze = () => {
    void act(async () => {
      await api.settlement.dismiss();
      await api.alert.close().catch(() => undefined);
    });
  };

  return (
    <div className="alert-root">
      <div
        className={cx('alert-card', isBreak && 'break')}
        role="alert"
        aria-live="assertive"
        onClick={() => openMain(alert.kind === 'focus-completed' ? 'today' : 'focus')}
      >
        <div className="alert-head">
          <span className="alert-icon">
            <Icon name={isBreak ? 'coffee' : 'timer'} size={18} />
          </span>
          <div className="alert-headings">
            <div className="alert-title">{alert.title}</div>
            <div className="alert-subtitle" title={alert.subtitle}>
              {alert.subtitle}
            </div>
          </div>
          <button
            type="button"
            className="alert-close"
            onClick={(event) => {
              event.stopPropagation();
              close();
            }}
            aria-label="关闭提示"
            title="关闭提示"
          >
            <Icon name="x" size={14} />
          </button>
        </div>

        {alert.note && !error && (
          <div className="alert-note">
            <Icon name="check" size={13} />
            <span>{alert.note}</span>
          </div>
        )}
        {error && <div className="alert-error">{error}</div>}

        {isBreak ? (
          <div className="alert-actions">
            <button
              type="button"
              className="alert-btn primary"
              onClick={(event) => {
                event.stopPropagation();
                openMain('focus');
              }}
              disabled={busy}
            >
              <Icon name="play" size={13} />
              开始新的专注
            </button>
            <button
              type="button"
              className="alert-btn ghost"
              onClick={(event) => {
                event.stopPropagation();
                close();
              }}
            >
              关闭
            </button>
          </div>
        ) : (
          <div className="alert-actions">
            {alert.can_start_break && alert.break_type ? (
              <button
                type="button"
                className="alert-btn primary"
                onClick={(event) => {
                  event.stopPropagation();
                  startBreak();
                }}
                disabled={busy}
              >
                <Icon name="coffee" size={13} />
                开始{breakLabel}
                {breakMinutes > 0 ? ` ${breakMinutes} 分钟` : ''}
              </button>
            ) : (
              <button
                type="button"
                className="alert-btn primary"
                onClick={(event) => {
                  event.stopPropagation();
                  snooze();
                }}
                disabled={busy}
              >
                知道了
              </button>
            )}
            <button
              type="button"
              className="alert-btn"
              onClick={(event) => {
                event.stopPropagation();
                openMain('today');
              }}
              disabled={busy}
            >
              {alert.can_complete_task ? '查看并结算' : '查看'}
            </button>
            {alert.can_start_break && (
              <button
                type="button"
                className="alert-btn ghost"
                onClick={(event) => {
                  event.stopPropagation();
                  snooze();
                }}
                disabled={busy}
              >
                稍后
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
