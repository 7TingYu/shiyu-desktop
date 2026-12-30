import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import { FocusView } from './components/FocusView';
import { Icon } from './components/Icons';
import { Modal } from './components/Modal';
import { SettlementModal } from './components/SettlementModal';
import { Sidebar } from './components/Sidebar';
import { AppContext, type AppContextValue, type ConfirmOptions, type TaskModalRequest, type ToastMessage } from './context';
import { HabitModal } from './modals/HabitModal';
import { TaskModal } from './modals/TaskModal';
import { Onboarding } from './onboarding/Onboarding';
import { FocusPage } from './pages/FocusPage';
import { HabitsPage } from './pages/HabitsPage';
import { SettingsPage } from './pages/SettingsPage';
import { TasksPage } from './pages/TasksPage';
import { TodayPage } from './pages/TodayPage';
import { playAlarm, playTone } from './sound';
import type { HabitView, SmartList, Snapshot, Tab } from './types';
import { cx, errorMessage, toDateStr } from './utils';

const TAB_KEYS: Record<string, Tab> = { '1': 'today', '2': 'tasks', '3': 'focus', '4': 'habits' };

export function App() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [bootError, setBootError] = useState('');
  const [tab, setTab] = useState<Tab>('today');
  const [smartList, setSmartList] = useState<SmartList>('inbox');
  const [habitDetailId, setHabitDetailId] = useState<string | null>(null);
  const [focusViewOpen, setFocusViewOpen] = useState(false);
  const [taskModalRequest, setTaskModalRequest] = useState<TaskModalRequest | null>(null);
  const [habitModalState, setHabitModalState] = useState<{ habit: HabitView | null } | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmOptions | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [now, setNow] = useState(() => Date.now());

  const toastSeq = useRef(0);
  const confirmResolverRef = useRef<((value: boolean) => void) | null>(null);
  const snapshotRef = useRef<Snapshot | null>(snapshot);
  snapshotRef.current = snapshot;

  const pushToast = useCallback((message: string, tone: ToastMessage['tone'] = 'default') => {
    const id = ++toastSeq.current;
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3200);
  }, []);

  const run = useCallback(
    async <T,>(fn: () => Promise<T>, opts?: { successMessage?: string }): Promise<T | undefined> => {
      try {
        const result = await fn();
        if (opts?.successMessage) pushToast(opts.successMessage, 'success');
        return result;
      } catch (err) {
        pushToast(errorMessage(err), 'error');
        return undefined;
      }
    },
    [pushToast]
  );

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    if (confirmResolverRef.current) {
      confirmResolverRef.current(false);
      confirmResolverRef.current = null;
    }
    return new Promise<boolean>((resolve) => {
      confirmResolverRef.current = resolve;
      setConfirmState(options);
    });
  }, []);

  const closeConfirm = useCallback((value: boolean) => {
    const resolve = confirmResolverRef.current;
    confirmResolverRef.current = null;
    setConfirmState(null);
    if (resolve) resolve(value);
  }, []);

  const openTaskModal = useCallback((req?: TaskModalRequest) => {
    setTaskModalRequest(req ?? {});
  }, []);

  const openHabitModal = useCallback((habit?: HabitView | null) => {
    setHabitModalState({ habit: habit ?? null });
  }, []);

  const openFocusView = useCallback(() => setFocusViewOpen(true), []);
  const closeFocusView = useCallback(() => setFocusViewOpen(false), []);

  /* ------------------------------ bootstrap ------------------------------ */

  const refreshSnapshot = useCallback(async () => {
    const snap = await api.app.snapshot();
    setSnapshot(snap);
    setNow(Date.now());
  }, []);

  useEffect(() => {
    let alive = true;
    const offChanged = api.events.onChanged((snap: Snapshot) => {
      if (!alive) return;
      setSnapshot(snap);
      setNow(Date.now());
    });
    const offSound = api.events.onSound((payload) => {
      if (!payload || !payload.name) return;
      if (payload.repeat && payload.repeat > 1) playAlarm(payload.name, payload.repeat);
      else playTone(payload.name);
    });
    const offNavigate = api.events.onNavigate((payload) => {
      if (!payload) return;
      if (payload.tab) setTab(payload.tab);
      if (payload.habitId) {
        setHabitDetailId(payload.habitId);
        setTab('habits');
      }
      if (payload.focusView) setFocusViewOpen(true);
    });

    api.app
      .snapshot()
      .then((snap) => {
        if (!alive) return;
        setSnapshot(snap);
        setNow(Date.now());
      })
      .catch((err) => {
        if (alive) setBootError(errorMessage(err));
      });

    return () => {
      alive = false;
      offChanged();
      offSound();
      offNavigate();
    };
  }, []);

  /* ------------------------------ effects ------------------------------ */

  const theme = snapshot?.settings.theme ?? 'system';
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const resolved = theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;
      document.documentElement.dataset.theme = resolved;
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);

  const timerRunning = snapshot?.timer.phase !== 'idle' && snapshot?.timer.run_state === 'running';
  useEffect(() => {
    if (!timerRunning) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const todayStr = snapshot?.today ?? '';
  useEffect(() => {
    if (!todayStr) return;
    const id = window.setInterval(() => {
      setNow(Date.now());
      const localToday = toDateStr(new Date());
      if (localToday !== (snapshotRef.current?.today ?? '')) {
        void refreshSnapshot().catch(() => undefined);
      }
    }, 15000);
    return () => window.clearInterval(id);
  }, [todayStr, refreshSnapshot]);

  const timerPhase = snapshot?.timer.phase ?? 'idle';
  useEffect(() => {
    if (focusViewOpen && timerPhase === 'idle') setFocusViewOpen(false);
  }, [focusViewOpen, timerPhase]);

  const onboarded = snapshot?.settings.onboarded ?? true;
  const prevOnboardedRef = useRef<boolean | null>(null);
  useEffect(() => {
    if (!snapshot) return;
    const prev = prevOnboardedRef.current;
    prevOnboardedRef.current = onboarded;
    if (prev === false && onboarded) {
      setTab('today');
      setSmartList('inbox');
      setHabitDetailId(null);
    }
  }, [onboarded, snapshot]);

  useEffect(() => {
    if (!onboarded && focusViewOpen) setFocusViewOpen(false);
  }, [onboarded, focusViewOpen]);

  const hasSettlement = !!snapshot?.settlement;
  const anyModalOpen = !!taskModalRequest || !!habitModalState || !!confirmState || hasSettlement;
  const showOnboarding = !!snapshot && !onboarded;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const editable = !!target && !!target.closest('input, textarea, select, [contenteditable="true"]');

      if (event.key === 'Escape') {
        if (showOnboarding) return;
        if (anyModalOpen) return;
        if (focusViewOpen) {
          event.preventDefault();
          setFocusViewOpen(false);
        }
        return;
      }

      if (showOnboarding || anyModalOpen) return;

      if (focusViewOpen) {
        if (event.code === 'Space' || event.key === ' ') {
          if (editable) return;
          if (target && target.closest('button, a, [role="button"]')) return;
          event.preventDefault();
          const current = snapshotRef.current?.timer;
          if (!current || current.phase === 'idle') return;
          void run(() => (current.run_state === 'paused' ? api.focus.resume() : api.focus.pause()));
        }
        return;
      }

      if (editable) return;

      const mod = event.ctrlKey || event.metaKey;
      if (mod && !event.shiftKey && !event.altKey) {
        const key = event.key.toLowerCase();
        if (key === 'n') {
          const inline = document.querySelector<HTMLInputElement>('[data-inline-add]');
          if (inline) {
            event.preventDefault();
            inline.focus();
            inline.select();
          } else if (tab === 'today' || tab === 'tasks') {
            event.preventDefault();
            const snap = snapshotRef.current;
            openTaskModal({ defaults: { planDate: tab === 'today' ? snap?.today ?? null : null } });
          }
          return;
        }
        if (TAB_KEYS[event.key]) {
          event.preventDefault();
          const next = TAB_KEYS[event.key];
          if (next === 'habits') setHabitDetailId(null);
          setTab(next);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [anyModalOpen, focusViewOpen, openTaskModal, run, showOnboarding, tab]);

  /* ------------------------------ context ------------------------------ */

  const contextValue = useMemo<AppContextValue | null>(() => {
    if (!snapshot) return null;
    return {
      snapshot,
      now,
      tab,
      smartList,
      habitDetailId,
      focusViewOpen,
      setTab,
      setSmartList,
      setHabitDetailId,
      openFocusView,
      closeFocusView,
      openTaskModal,
      openHabitModal,
      confirm,
      toast: pushToast,
      run,
    };
  }, [
    snapshot,
    now,
    tab,
    smartList,
    habitDetailId,
    focusViewOpen,
    openFocusView,
    closeFocusView,
    openTaskModal,
    openHabitModal,
    confirm,
    pushToast,
    run,
  ]);

  if (!snapshot || !contextValue) {
    return (
      <div className="boot-screen">
        <div className="boot-mark">
          <Icon name="timer" size={26} />
        </div>
        <p className="boot-title">{bootError ? '无法打开时屿' : '正在打开时屿…'}</p>
        <p className="boot-text">{bootError || '正在读取本地数据，请稍候。'}</p>
        {bootError && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => window.location.reload()}>
            重新尝试
          </button>
        )}
      </div>
    );
  }

  return (
    <AppContext.Provider value={contextValue}>
      <div className="app">
        <Sidebar />
        <main className="main">
          {tab === 'today' && <TodayPage />}
          {tab === 'tasks' && <TasksPage />}
          {tab === 'focus' && <FocusPage />}
          {tab === 'habits' && <HabitsPage />}
          {tab === 'settings' && <SettingsPage />}
        </main>
      </div>

      {!showOnboarding && taskModalRequest && (
        <TaskModal
          task={taskModalRequest.task}
          defaults={taskModalRequest.defaults}
          onClose={() => setTaskModalRequest(null)}
        />
      )}

      {!showOnboarding && habitModalState && (
        <HabitModal habit={habitModalState.habit} onClose={() => setHabitModalState(null)} />
      )}

      {!showOnboarding && snapshot.settlement && <SettlementModal />}

      {!showOnboarding && confirmState && (
        <Modal
          title={confirmState.title}
          size="sm"
          showClose={false}
          onClose={() => closeConfirm(false)}
          footer={
            <div className="modal-foot-right">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => closeConfirm(false)}
                {...(confirmState.danger ? { 'data-autofocus': 'true' } : {})}
              >
                {confirmState.cancelLabel || '取消'}
              </button>
              <button
                type="button"
                className={cx('btn', confirmState.danger ? 'btn-danger-solid' : 'btn-primary')}
                onClick={() => closeConfirm(true)}
                {...(!confirmState.danger ? { 'data-autofocus': 'true' } : {})}
              >
                {confirmState.confirmLabel || '确定'}
              </button>
            </div>
          }
        >
          {confirmState.message && <p className="modal-message">{confirmState.message}</p>}
        </Modal>
      )}

      {!showOnboarding && focusViewOpen && snapshot.timer.phase !== 'idle' && <FocusView />}

      {showOnboarding && <Onboarding />}

      <div className="toast-stack" aria-live="polite">
        {toasts.map((item) => (
          <div key={item.id} className={cx('toast', item.tone !== 'default' && item.tone)}>
            <Icon name={item.tone === 'success' ? 'check' : item.tone === 'error' ? 'flag' : 'leaf'} size={14} />
            <span>{item.message}</span>
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}
