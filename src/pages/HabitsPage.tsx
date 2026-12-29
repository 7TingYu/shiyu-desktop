import type { CSSProperties } from 'react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { HabitCard } from '../components/HabitCard';
import { Icon } from '../components/Icons';
import { useApp } from '../context';
import type { HabitDetail as HabitDetailData } from '../types';
import {
  WEEKDAY_SHORT,
  addDays,
  addMonths,
  cx,
  errorMessage,
  formatPercent,
  habitIconBackground,
  habitScheduleText,
  isScheduledOn,
  monthLabel,
  monthOf,
} from '../utils';

export function HabitsPage() {
  const { snapshot, habitDetailId, setHabitDetailId, openHabitModal } = useApp();
  const { habits } = snapshot;
  const [showArchived, setShowArchived] = useState(false);

  useEffect(() => {
    if (!habitDetailId) return;
    const exists = [...habits.today, ...habits.rest, ...habits.archived].some((h) => h.id === habitDetailId);
    if (!exists) setHabitDetailId(null);
  }, [habitDetailId, habits, setHabitDetailId]);

  if (habitDetailId) {
    return <HabitDetail habitId={habitDetailId} />;
  }

  const hasActive = habits.today.length > 0 || habits.rest.length > 0;

  return (
    <div className="page page-habits">
      <div className="page-head">
        <div className="page-head-left">
          <div className="page-kicker">打卡 · 微习惯</div>
          <h1 className="page-title">打卡</h1>
          <p className="page-sub">不必一次做很多，只要今天也出现。</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-primary" onClick={() => openHabitModal(null)}>
            <Icon name="plus" size={15} />
            新建习惯
          </button>
        </div>
      </div>

      <section className="habit-section">
        <div className="section-heading">
          <span className="section-heading-title">今天要打卡</span>
          <span className="section-heading-count">
            {habits.today_done} / {habits.today_total}
          </span>
          <span className="section-heading-line" />
        </div>
        {habits.today.length > 0 ? (
          <div className="habit-grid">
            {habits.today.map((habit) => (
              <HabitCard key={habit.id} habit={habit} variant="today" />
            ))}
          </div>
        ) : (
          <div className="panel">
            <div className="empty-state">
              <div className="empty-icon">
                <Icon name={hasActive ? 'coffee' : 'habit'} size={24} />
              </div>
              <p className="empty-title">{hasActive ? '今天是休息日' : '开始第一个小习惯'}</p>
              <p className="empty-text">
                {hasActive
                  ? '你设置的习惯今天都不需要打卡，享受休息日吧。'
                  : '每天喝够水、读几页书、睡前拉伸……选一件小事，让它慢慢变成日常。'}
              </p>
              {!hasActive && (
                <div className="empty-actions">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => openHabitModal(null)}>
                    <Icon name="plus" size={13} />
                    创建习惯
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {habits.rest.length > 0 && (
        <section className="habit-section">
          <div className="section-heading">
            <span className="section-heading-title">今天休息</span>
            <span className="section-heading-count">{habits.rest.length}</span>
            <span className="section-heading-line" />
          </div>
          <div className="habit-grid">
            {habits.rest.map((habit) => (
              <HabitCard key={habit.id} habit={habit} variant="rest" />
            ))}
          </div>
        </section>
      )}

      {habits.archived.length > 0 && (
        <section>
          <button
            type="button"
            className={cx('archived-toggle', showArchived && 'open')}
            onClick={() => setShowArchived((open) => !open)}
            aria-expanded={showArchived}
          >
            <Icon name="archive" size={14} />
            已归档 · {habits.archived.length}
            <Icon name="chevron-down" size={13} />
          </button>
          {showArchived && (
            <div className="archived-list habit-grid">
              {habits.archived.map((habit) => (
                <HabitCard key={habit.id} habit={habit} variant="archived" />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function HabitDetail({ habitId }: { habitId: string }) {
  const { snapshot, run, toast, setHabitDetailId, openHabitModal, openFocusView } = useApp();
  const { today, timer } = snapshot;
  const [month, setMonth] = useState(monthOf(today));
  const [detail, setDetail] = useState<HabitDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api.habits
      .detail(habitId, month)
      .then((data) => {
        if (!alive) return;
        setDetail(data);
        setError('');
        setLoading(false);
      })
      .catch((err) => {
        if (!alive) return;
        setDetail(null);
        setError(errorMessage(err));
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [habitId, month, snapshot.revision]);

  const backToTop = (
    <div className="detail-topbar">
      <button type="button" className="link-btn muted" onClick={() => setHabitDetailId(null)}>
        <Icon name="arrow-left" size={14} style={{ verticalAlign: '-2px', marginRight: 4 }} />
        返回打卡
      </button>
      {detail && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openHabitModal(detail.habit)}>
          <Icon name="edit" size={13} />
          编辑习惯
        </button>
      )}
    </div>
  );

  if (!detail) {
    return (
      <div className="page page-habits">
        <div className="detail-wrap">
          {backToTop}
          <div className="panel">
            <div className="empty-state">
              <div className="empty-icon">
                <Icon name={error ? 'flag' : 'habit'} size={24} />
              </div>
              <p className="empty-title">{error ? '无法查看这个习惯' : '正在加载…'}</p>
              {error && <p className="empty-text">{error}</p>}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const habit = detail.habit;
  const isCurrentMonth = month >= monthOf(today);
  const archived = !!habit.archived_at;
  const checkedToday = habit.checked_today;
  const canCheckToday = habit.scheduled_today && !archived;
  const isActiveHabit =
    timer.phase === 'focus' && timer.source_type === 'habit' && timer.source_id === habit.id && timer.run_state !== 'idle';
  const canFocus = canCheckToday && !checkedToday && habit.focus_enabled;

  const changeMonth = (delta: number) => {
    const next = addMonths(month, delta);
    if (next > monthOf(today)) return;
    setDetail(null);
    setMonth(next);
  };

  const toggleCheckin = () => {
    if (!canCheckToday) return;
    if (checkedToday) void run(() => api.habits.uncheck(habit.id));
    else void run(() => api.habits.checkin(habit.id));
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

  const checkinSet = new Set(detail.checkin_dates);
  const blanks = detail.calendar.first_weekday - 1;
  const cells: (string | null)[] = [
    ...Array.from({ length: blanks }, () => null),
    ...Array.from({ length: detail.calendar.days }, (_, index) => addDays(detail.calendar.start, index)),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const rateText = formatPercent(detail.stats.month_rate);

  return (
    <div className="page page-habits">
      <div className="detail-wrap">
        {backToTop}

        <div className="panel detail-head-card" style={{ '--habit-color': habit.color } as CSSProperties}>
          <span className="detail-head-icon" style={{ background: habitIconBackground(habit.color), color: habit.color }}>
            <Icon name={habit.icon} size={26} />
          </span>
          <div className="detail-head-info">
            <h1 className="detail-name">{habit.name}</h1>
            <div className="detail-meta">
              <span>{habitScheduleText(habit)}</span>
              {habit.current_streak > 0 && (
                <span className="streak-inline">
                  <Icon name="flame" size={11} />
                  连续 {habit.current_streak} 天
                </span>
              )}
              {habit.focus_enabled && <span className="tag tomato">专注打卡</span>}
              {habit.reminder_time && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <Icon name="bell" size={11} />
                  每日 {habit.reminder_time} 提醒
                </span>
              )}
              {archived && <span className="tag muted">已归档</span>}
              {!archived && !habit.scheduled_today && <span className="tag muted">今天休息</span>}
            </div>
          </div>
          <div className="detail-actions">
            {archived ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleRestore}>
                <Icon name="restore" size={13} />
                恢复习惯
              </button>
            ) : (
              <>
                {canFocus && (
                  <button type="button" className="btn btn-soft btn-sm" onClick={handleFocus}>
                    <Icon name={isActiveHabit ? 'timer' : 'play'} size={12} />
                    {isActiveHabit ? '进入专注' : '专注打卡'}
                  </button>
                )}
                {canCheckToday && (
                  <button
                    type="button"
                    className={cx('btn btn-sm', checkedToday ? 'btn-secondary' : 'btn-moss')}
                    onClick={toggleCheckin}
                    title={checkedToday ? '点击撤销今日打卡' : '完成今日打卡'}
                  >
                    <Icon name="check" size={14} />
                    {checkedToday ? '今日已打卡' : '今日打卡'}
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        <div className="detail-stats">
          <div className="detail-stat">
            <span className="detail-stat-label">当前连续</span>
            <div className="detail-stat-value">
              {detail.stats.current_streak}
              <small>天</small>
            </div>
            <div className="detail-stat-sub">按当前打卡计划回溯计算</div>
          </div>
          <div className="detail-stat">
            <span className="detail-stat-label">最长连续</span>
            <div className="detail-stat-value">
              {detail.stats.longest_streak}
              <small>天</small>
            </div>
            <div className="detail-stat-sub">历史最佳记录</div>
          </div>
          <div className="detail-stat">
            <span className="detail-stat-label">{monthLabel(month)}完成率</span>
            <div className="detail-stat-value">{rateText}</div>
            <div className="detail-stat-sub">
              {detail.stats.month_due > 0
                ? `已打卡 ${detail.stats.month_checked} / 应打卡 ${detail.stats.month_due} 天`
                : '本月暂无应打卡日'}
            </div>
          </div>
        </div>

        <div className="panel calendar-panel" style={{ '--habit-color': habit.color } as CSSProperties}>
          <div className="calendar-head">
            <div>
              <div className="calendar-title">{monthLabel(month)}</div>
              <div className="calendar-month-rate">月完成率 {rateText}</div>
            </div>
            <div className="calendar-nav">
              <button type="button" className="icon-btn" onClick={() => changeMonth(-1)} aria-label="上个月" title="上个月">
                <Icon name="chevron-left" size={18} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => changeMonth(1)}
                disabled={isCurrentMonth}
                aria-label="下个月"
                title={isCurrentMonth ? '已经是当前月' : '下个月'}
                style={isCurrentMonth ? { opacity: 0.35, cursor: 'default' } : undefined}
              >
                <Icon name="chevron-right" size={18} />
              </button>
            </div>
          </div>

          <div className="calendar-weekdays">
            {WEEKDAY_SHORT.map((day) => (
              <div key={day} className="cal-weekday">
                {day}
              </div>
            ))}
          </div>
          <div className="calendar-grid">
            {cells.map((dateStr, index) => {
              if (!dateStr) return <div key={`empty-${index}`} className="cal-day empty" />;
              const checked = checkinSet.has(dateStr);
              const scheduled = isScheduledOn(habit, dateStr);
              const beforeCreation = dateStr < detail.created_date;
              const isToday = dateStr === detail.today;
              const isFuture = dateStr > detail.today;
              const offPlan = !scheduled || beforeCreation;
              const missed = scheduled && !beforeCreation && !checked && !isToday && !isFuture;
              const dayNumber = Number(dateStr.slice(8, 10));
              const stateText = checked ? '已打卡' : missed ? '漏打' : offPlan ? '非计划日' : isFuture ? '未到' : isToday ? '今天' : '';
              return (
                <div
                  key={dateStr}
                  className={cx(
                    'cal-day',
                    checked && 'checked',
                    missed && 'missed',
                    isToday && 'today',
                    isFuture && 'future',
                    offPlan && 'off-plan'
                  )}
                  title={`${dateStr}${stateText ? ' · ' + stateText : ''}`}
                >
                  <span>{dayNumber}</span>
                  {checked ? (
                    <>
                      <span className="cal-dot" />
                      <span className="cal-day-check">
                        <Icon name="check" size={9} strokeWidth={2.8} />
                      </span>
                    </>
                  ) : (
                    <span className="cal-dot" />
                  )}
                </div>
              );
            })}
          </div>

          <div className="calendar-legend">
            <span className="legend-item">
              <span className="legend-swatch checked" />
              已打卡
            </span>
            <span className="legend-item">
              <span className="legend-swatch missed" />
              漏打
            </span>
            <span className="legend-item">
              <span className="legend-swatch today" />
              今天
            </span>
            <span className="legend-item">
              <span className="legend-swatch off" />
              非计划日
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
