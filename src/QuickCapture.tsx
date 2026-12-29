import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import { Icon } from './components/Icons';
import type { ThemeSetting } from './types';
import { errorMessage } from './utils';

function applyTheme(theme: ThemeSetting) {
  const resolved =
    theme === 'system' ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme;
  document.documentElement.dataset.theme = resolved;
}

export function QuickCapture() {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const themeRef = useRef<ThemeSetting>('system');

  const focusInput = useCallback(() => {
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, []);

  useEffect(() => {
    document.documentElement.classList.add('quick-html');
    document.body.classList.add('quick-window');

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onMediaChange = () => {
      if (themeRef.current === 'system') applyTheme('system');
    };
    media.addEventListener('change', onMediaChange);

    const offShown = api.events.onQuickShown(() => {
      setValue('');
      setError('');
      setBusy(false);
      focusInput();
      void api.app
        .snapshot()
        .then((snap) => {
          themeRef.current = snap.settings.theme;
          applyTheme(snap.settings.theme);
        })
        .catch(() => undefined);
    });

    void api.app
      .snapshot()
      .then((snap) => {
        themeRef.current = snap.settings.theme;
        applyTheme(snap.settings.theme);
      })
      .catch(() => applyTheme('system'));

    focusInput();

    return () => {
      offShown();
      media.removeEventListener('change', onMediaChange);
    };
  }, [focusInput]);

  const submit = async () => {
    if (busy) return;
    const clean = value.trim();
    if (!clean) {
      setError('写点什么再添加吧');
      focusInput();
      return;
    }
    if (clean.length > 120) {
      setError('任务标题最多 120 个字符');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.quick.add(clean);
      setValue('');
      setBusy(false);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
      focusInput();
    }
  };

  const hide = () => {
    void api.quick.hide().catch(() => undefined);
  };

  return (
    <div className="quick-root">
      <form
        className="quick-card"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <span className="quick-icon">
          <Icon name="inbox" size={18} />
        </span>
        <div className="quick-content">
          <input
            ref={inputRef}
            className="quick-input"
            type="text"
            value={value}
            maxLength={120}
            placeholder="记一件事，放进收集箱…"
            aria-label="快速收集任务"
            autoFocus
            onChange={(event) => {
              setValue(event.target.value);
              if (error) setError('');
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                hide();
              }
            }}
          />
          <div className="quick-hint" aria-live="polite">
            {error ? (
              <span className="quick-error">{error}</span>
            ) : (
              <>
                <span className="kbd">Enter</span> 加入收集箱
                <span className="kbd" style={{ marginLeft: 6 }}>
                  Esc
                </span>{' '}
                取消
              </>
            )}
          </div>
        </div>
        <span className="quick-brand">时屿</span>
      </form>
    </div>
  );
}
