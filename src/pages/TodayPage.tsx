import { useState } from 'react';
import { api } from '../api';
import { FocusCard } from '../components/FocusCard';
import { Icon } from '../components/Icons';
import { TaskRow } from '../components/TaskRow';
import { useApp } from '../context';
import type { HabitView } from '../types';
import {
  cx,
  formatDateHeading,
  greetingFor,
  habitScheduleText,
  remainingMsOf,
  formatClock,
} from '../utils';

function HabitMiniRow({ habit }: { habit: HabitView }) {
  const { snapshot, now, run, setTab, setHabitDetailId, openFocusView } = useApp();
  const { timer } = snapshot;
  const isActiveHabit =
    timer.phase === 'focus' && timer.source_type === 'habit' && timer.source_id === habit.id && timer.run_state !== 'idle';

  const handleCheck = () => {
    if (habit.checked_today) {
      void run(() => api.habits.uncheck(habit.id));
    } else {
      void run(() => api.habits.checkin(habit.id));
    }
  };

  const handleFocus = () => {
    if (isActiveHabit) {
      openFocusView();
      return;
    }
    void run(() => api.focus.start({ sourceType: 'habit', sourceId: habit.id }));
  };

  const openDetail = () => {
    setHabitDetailId(habit.id);
    setTab('habits');
  };

  let subText: string;
  let subFocus = false;
  if (habit.checked_today) {
    subText = habit.checkin_source === 'focus' ? '专注完成' : '手动打卡';
  } else if (habit.focus_enabled) {
    subText = isActiveHabit ? `专注中 · ${formatClock(remainingMsOf(timer, now))}` : '专注打卡 · 点击左侧开始';
    subFocus = true;
  } else {
    subText = habitScheduleText(habit);
  }

  return (
    <div className={cx('habit-mini', habit.checked_today && 'checked')}>
      {habit.checked_today ? (
        <button
          type="button"
          className="mini-check checked"
          onClick={handleCheck}
          aria-label={`撤销「${habit.name}」今日打卡`}
          title="点击撤销今日打卡"
        >
          <Icon name="check" size={12} strokeWidth={2.6} />
        </button>
      ) : habit.focus_enabled ? (
        <button
          type="button"
          className="mini-check focus-check"
          onClick={handleFocus}
          aria-label={isActiveHabit ? '进入当前专注' : `用专注完成「${habit.name}」`}
          title={isActiveHabit ? '进入当前专注' : '专注打卡：开始一轮专注'}
        >
          <Icon name={isActiveHabit ? 'timer' : 'play'} size={10} />
        </button>
      ) : (
        <button
          type="button"
          className="mini-check"
          onClick={handleCheck}
          aria-label={`为「${habit.name}」打卡`}
          title="完成今日打卡"
        >
          <Icon name="check" size={12} strokeWidth={2.6} />
        </button>
      )}
      <div className="mini-info">
        <button type="button" className="mini-name mini-name-btn" onClick={openDetail} title={`查看「${habit.name}」`}>
          {habit.name}
        </button>
        <span className={cx('mini-sub', subFocus && 'focus')}>{subText}</span>
      </div>
      {habit.current_streak > 0 && <span className="mini-streak">{habit.current_streak} 天</span>}
    </div>
  );
}

export function TodayPage() {
  const { snapshot, now, run, setTab, openTaskModal } = useApp();
  const { tasks, habits, focus, settings } = snapshot;
  const { today_incomplete, today_completed, counts } = tasks;
  const [quickTitle, setQuickTitle] = useState('');
  const [doneOpen, setDoneOpen] = useState(false);

  const nowDate = new Date(now);
  const greeting = greetingFor(nowDate);

  const submitQuick = async () => {
    const clean = quickTitle.trim();
    if (!clean) return;
    const result = await run(() =>
      api.tasks.create({ title: clean, note: '', planDate: snapshot.today, priority: 0 })
    );
    if (result !== undefined) setQuickTitle('');
  };

  const handleFreeFocus = () => {
    void run(() => api.focus.start({ sourceType: 'free' }));
  };

  const goal = settings.daily_goal_sessions;
  const goalMet = goal > 0 && focus.today_rounds >= goal;
  const allDone = today_incomplete.length === 0 && today_completed.length > 0;
  const dayEmpty = today_incomplete.length === 0 && today_completed.length === 0;

  return (
    <div className="page page-today">
      <div className="today-layout">
        <div className="today-main">
          <div className="today-head">
            <div>
              <h1 className="hello-title">{greeting}，今天也按自己的节奏来。</h1>
              <div className="hello-date">{formatDateHeading(snapshot.today)} · 时屿工作台</div>
            </div>
            <div className="today-head-right">
              {goal > 0 && (
                <span className={cx('goal-pill', goalMet && 'met')} title="今日专注轮数目标可在设置中调整">
                  <Icon name="target" size={13} />
                  {goalMet ? '今日专注目标已达成' : `今日专注目标 ${focus.today_rounds} / ${goal} 轮`}
                </span>
              )}
              <button type="button" className="btn btn-primary btn-sm" onClick={() => openTaskModal({ defaults: { planDate: snapshot.today } })}>
                <Icon name="plus" size={14} />
                新建任务
              </button>
            </div>
          </div>

          <div className="stats-strip">
            <div className="stat-card">
              <span className="stat-icon tomato">
                <Icon name="list" size={17} />
              </span>
              <span className="stat-info">
                <span className="stat-label">今日待办</span>
                <span className="stat-value">
                  {counts.today_completed}
                  <small>/ {counts.today_total} 完成</small>
                </span>
              </span>
            </div>
            <div className="stat-card">
              <span className="stat-icon amber">
                <Icon name="timer" size={17} />
              </span>
              <span className="stat-info">
                <span className="stat-label">今日专注</span>
                <span className="stat-value">
                  {focus.today_minutes}
                  <small>分钟 · {focus.today_rounds} 轮</small>
                </span>
              </span>
            </div>
            <div className="stat-card">
              <span className="stat-icon moss">
                <Icon name="habit" size={17} />
              </span>
              <span className="stat-info">
                <span className="stat-label">今日打卡</span>
                <span className="stat-value">
                  {habits.today_done}
                  <small>/ {habits.today_total} 项</small>
                </span>
              </span>
            </div>
          </div>

          <section className="today-panel panel" aria-label="今日任务">
            <form
              className="inline-add"
              onSubmit={(event) => {
                event.preventDefault();
                void submitQuick();
              }}
            >
              <span className="inline-add-icon">
                <Icon name="plus" size={17} />
              </span>
              <input
                data-inline-add="true"
                type="text"
                value={quickTitle}
                maxLength={120}
                placeholder="添加一项今日任务，按回车确认…"
                aria-label="添加今日任务"
                onChange={(event) => setQuickTitle(event.target.value)}
              />
              <span className="inline-add-hint">回车添加</span>
              <button type="submit" className="btn btn-soft btn-sm" disabled={!quickTitle.trim()}>
                添加
              </button>
            </form>

            {today_incomplete.length > 0 ? (
              <div className="task-list">
                {today_incomplete.map((task) => (
                  <TaskRow key={task.id} task={task} variant="today" />
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <div className="empty-icon">
                  <Icon name={allDone ? 'sun' : 'today'} size={24} />
                </div>
                <p className="empty-title">{allDone ? '今天的任务都完成了' : '今天还没有要做的任务'}</p>
                <p className="empty-text">
                  {allDone
                    ? '做得不错。给自己留一点空白，或者去喝口水、活动一下。'
                    : '把最重要的一件事写下来，从它开始。也可以先来一轮自由专注。'}
                </p>
                <div className="empty-actions">
                  {allDone ? (
                    <button type="button" className="btn btn-soft btn-sm" onClick={handleFreeFocus}>
                      <Icon name="timer" size={13} />
                      再来一轮自由专注
                    </button>
                  ) : (
                    <button type="button" className="btn btn-soft btn-sm" onClick={() => setTab('focus')}>
                      <Icon name="timer" size={13} />
                      去专注页
                    </button>
                  )}
                </div>
              </div>
            )}

            {today_completed.length > 0 && (
              <div className="completed-fold">
                <button
                  type="button"
                  className="fold-toggle"
                  onClick={() => setDoneOpen((open) => !open)}
                  aria-expanded={doneOpen}
                >
                  <span className="fold-toggle-left">
                    <span className={cx('fold-chevron', doneOpen && 'open')}>
                      <Icon name="chevron-down" size={14} />
                    </span>
                    今日已完成 · {today_completed.length}
                  </span>
                  <span>{doneOpen ? '收起' : '展开'}</span>
                </button>
                {doneOpen && (
                  <div className="task-list today-done-zone">
                    {today_completed.map((task) => (
                      <TaskRow key={task.id} task={task} variant="completed" />
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        <aside className="context-panel" aria-label="专注与打卡">
          <FocusCard />
          <div className="context-habits panel">
            <div className="context-habits-head">
              <span className="context-habits-title">今日习惯</span>
              <button type="button" className="context-habits-more" onClick={() => setTab('habits')}>
                全部
                <Icon name="chevron-right" size={12} />
              </button>
            </div>
            {habits.today.length > 0 ? (
              habits.today.map((habit) => <HabitMiniRow key={habit.id} habit={habit} />)
            ) : habits.rest.length > 0 ? (
              <div className="habits-mini-empty">今天没有需要打卡的习惯，安心休息。</div>
            ) : (
              <div className="habits-mini-empty">
                还没有习惯。去创建一个小目标，让坚持被看见。
                <div style={{ marginTop: 8 }}>
                  <button type="button" className="link-btn" onClick={() => setTab('habits')}>
                    去创建习惯
                  </button>
                </div>
              </div>
            )}
            {habits.today.length > 0 && habits.rest.length > 0 && (
              <div className="habits-mini-empty" style={{ paddingTop: 8, paddingBottom: 4 }}>
                另有 {habits.rest.length} 个习惯今天休息。
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
