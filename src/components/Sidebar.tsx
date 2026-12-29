import { useApp } from '../context';
import type { SmartList, Tab } from '../types';
import { cx, formatClock, remainingMsOf } from '../utils';
import { Icon } from './Icons';

const NAV_ITEMS: { tab: Tab; label: string; icon: string }[] = [
  { tab: 'today', label: '今天', icon: 'today' },
  { tab: 'tasks', label: '待办', icon: 'list' },
  { tab: 'focus', label: '专注', icon: 'timer' },
  { tab: 'habits', label: '打卡', icon: 'habit' },
];

const SUB_ITEMS: { key: SmartList; label: string }[] = [
  { key: 'inbox', label: '收集箱' },
  { key: 'planned', label: '计划' },
  { key: 'completed', label: '已完成' },
];

export function Sidebar() {
  const { snapshot, now, tab, smartList, setTab, setSmartList, setHabitDetailId, openFocusView } = useApp();
  const { timer, tasks } = snapshot;
  const counts = tasks.counts;
  const active = timer.phase !== 'idle';
  const isBreak = timer.phase === 'short_break' || timer.phase === 'long_break';
  const paused = timer.run_state === 'paused';

  const subCount = (key: SmartList): number => {
    if (key === 'inbox') return counts.inbox;
    if (key === 'planned') return counts.planned;
    return counts.completed_total;
  };

  const handleMainNav = (next: Tab) => {
    if (next === 'tasks' && tab === 'tasks') {
      setSmartList('inbox');
      return;
    }
    if (next === 'habits') {
      setHabitDetailId(null);
    }
    setTab(next);
  };

  const timerStateText = isBreak
    ? paused
      ? '休息已暂停'
      : timer.phase === 'short_break'
        ? '短休中'
        : '长休中'
    : paused
      ? '专注已暂停'
      : '专注中';

  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true" />
        <span className="brand-text">
          <div className="brand-name">时屿</div>
          <div className="brand-sub">Shiyu</div>
        </span>
      </div>

      <nav className="sidebar-nav" aria-label="主导航">
        {NAV_ITEMS.map((item) => {
          const isActive = tab === item.tab;
          return (
            <div key={item.tab} style={{ display: 'contents' }}>
              <button
                type="button"
                className={cx('nav-item', isActive && 'active')}
                onClick={() => handleMainNav(item.tab)}
                title={item.label}
                aria-current={isActive ? 'page' : undefined}
              >
                <span className="nav-icon">
                  <Icon name={item.icon} size={19} />
                </span>
                <span className="nav-label">{item.label}</span>
                {item.tab === 'today' && counts.today_total > 0 && <span className="nav-badge">{counts.today_total}</span>}
                {item.tab === 'tasks' && counts.open_total > 0 && tab !== 'tasks' && (
                  <span className="nav-badge">{counts.open_total}</span>
                )}
              </button>
              {item.tab === 'tasks' &&
                tab === 'tasks' &&
                SUB_ITEMS.map((sub) => {
                  const count = subCount(sub.key);
                  return (
                    <button
                      key={sub.key}
                      type="button"
                      className={cx('nav-item sub', smartList === sub.key && 'active')}
                      onClick={() => setSmartList(sub.key)}
                      title={sub.label}
                      aria-current={smartList === sub.key ? 'true' : undefined}
                    >
                      <span className="nav-label">{sub.label}</span>
                      {count > 0 && <span className="nav-badge">{count}</span>}
                    </button>
                  );
                })}
            </div>
          );
        })}
      </nav>

      <div className="sidebar-spacer" />

      <div className="sidebar-bottom">
        {active && (
          <button
            type="button"
            className={cx('sidebar-timer', isBreak && 'is-break', paused && 'is-paused')}
            onClick={openFocusView}
            title="打开专注视图"
          >
            <span className="sidebar-timer-dot">
              <Icon name={paused ? 'pause' : isBreak ? 'coffee' : 'timer'} size={12} />
            </span>
            <span className="sidebar-timer-info">
              <span className="sidebar-timer-state">{timerStateText}</span>
              <span className="sidebar-timer-clock">{formatClock(remainingMsOf(timer, now))}</span>
            </span>
          </button>
        )}
        <button
          type="button"
          className={cx('nav-item', tab === 'settings' && 'active')}
          onClick={() => setTab('settings')}
          title="设置"
          aria-current={tab === 'settings' ? 'page' : undefined}
        >
          <span className="nav-icon">
            <Icon name="settings" size={19} />
          </span>
          <span className="nav-label">设置</span>
        </button>
      </div>
    </aside>
  );
}
