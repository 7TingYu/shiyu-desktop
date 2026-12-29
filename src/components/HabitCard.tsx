import { useRef, useState } from 'react';
import { api } from '../api';
import { useApp } from '../context';
import type { HabitView } from '../types';
import { cx, habitIconBackground, habitScheduleText } from '../utils';
import { Icon } from './Icons';

interface HabitCardProps {
  habit: HabitView;
  variant?: 'today' | 'rest' | 'archived';
}

export function HabitCard({ habit, variant = 'today' }: HabitCardProps) {
  const { snapshot, run, setHabitDetailId, openFocusView, toast } = useApp();
  const { timer } = snapshot;
  const [pulse, setPulse] = useState(false);
  const pulseTimer = useRef<number | null>(null);

  const isActiveHabit =
    timer.phase === 'focus' && timer.source_type === 'habit' && timer.source_id === habit.id && timer.run_state !== 'idle';

  const handleCheck = () => {
    if (variant === 'archived') return;
    if (habit.checked_today) {
      void run(() => api.habits.uncheck(habit.id));
      return;
    }
    setPulse(true);
    if (pulseTimer.current) window.clearTimeout(pulseTimer.current);
    pulseTimer.current = window.setTimeout(() => setPulse(false), 360);
    void run(() => api.habits.checkin(habit.id));
  };

  const handleFocus = () => {
    if (isActiveHabit) {
      openFocusView();
      return;
    }
    void run(() => api.focus.start({ sourceType: 'habit', sourceId: habit.id }));
  };

  const handleRestore = async () => {
    const result = await run(() => api.habits.unarchive(habit.id));
    if (result !== undefined) toast(`已恢复习惯「${habit.name}」`, 'success');
  };

  const openDetail = () => setHabitDetailId(habit.id);

  return (
    <div className={cx('habit-card', variant === 'today' && habit.checked_today && 'checked', variant === 'rest' && 'rest', variant === 'archived' && 'archived')}>
      <span
        className="habit-icon"
        style={{ background: habitIconBackground(habit.color), color: habit.color }}
        aria-hidden="true"
      >
        <Icon name={habit.icon} size={21} />
      </span>
      <div className="habit-card-info">
        <button type="button" className="habit-name-btn" onClick={openDetail} title={`查看「${habit.name}」`}>
          {habit.name}
        </button>
        <div className="habit-card-meta">
          <span>{habitScheduleText(habit)}</span>
          {habit.current_streak > 0 && (
            <span className="streak-inline">
              <Icon name="flame" size={11} />
              连续 {habit.current_streak} 天
            </span>
          )}
          {variant === 'today' && habit.checked_today && (
            <span className={cx(habit.checkin_source === 'focus' && 'source-focus')}>
              {habit.checkin_source === 'focus' ? '专注完成' : '手动打卡'}
            </span>
          )}
          {variant === 'today' && !habit.checked_today && habit.focus_enabled && (
            <span className="source-focus">专注打卡</span>
          )}
          {variant === 'rest' && <span>今天休息</span>}
          {variant === 'archived' && <span>已归档</span>}
        </div>
      </div>
      <div className="habit-card-actions">
        {variant === 'today' && !habit.checked_today && habit.focus_enabled && (
          <button
            type="button"
            className="habit-focus-btn"
            onClick={handleFocus}
            title={isActiveHabit ? '进入当前专注' : `用专注完成「${habit.name}」`}
            aria-label={isActiveHabit ? '进入当前专注' : `用专注完成${habit.name}`}
          >
            <Icon name={isActiveHabit ? 'timer' : 'play'} size={12} />
          </button>
        )}
        {variant === 'today' && (
          <button
            type="button"
            className={cx('check-circle', habit.checked_today && 'checked', pulse && 'just-checked')}
            onClick={handleCheck}
            aria-label={habit.checked_today ? `撤销「${habit.name}」今日打卡` : `为「${habit.name}」打卡`}
            aria-pressed={habit.checked_today}
            title={habit.checked_today ? '点击撤销今日打卡' : '完成今日打卡'}
          >
            <Icon name="check" size={16} strokeWidth={2.5} />
          </button>
        )}
        {variant === 'rest' && (
          <span className="check-circle rest-dot" title="今天无需打卡" aria-label="今天休息">
            <Icon name="coffee" size={13} />
          </span>
        )}
        {variant === 'archived' && (
          <button type="button" className="icon-btn" onClick={handleRestore} title="恢复习惯" aria-label={`恢复习惯${habit.name}`}>
            <Icon name="restore" size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
