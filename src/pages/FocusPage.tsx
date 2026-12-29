import { useEffect, useState } from 'react';
import { api } from '../api';
import { Icon } from '../components/Icons';
import { TimerRing } from '../components/TimerRing';
import { useApp } from '../context';
import { cx, formatClock, formatTime, remainingMsOf, totalMsOf } from '../utils';

export function FocusPage() {
  const { snapshot, now, run, confirm, openFocusView, setTab } = useApp();
  const { timer, tasks, habits, focus, settings } = snapshot;
  const [sourceValue, setSourceValue] = useState('free');

  const focusTasks = tasks.today_incomplete;
  const focusHabits = habits.today.filter((h) => h.focus_enabled && !h.checked_today);

  useEffect(() => {
    if (sourceValue.startsWith('task:') && !focusTasks.some((t) => `task:${t.id}` === sourceValue)) {
      setSourceValue('free');
    } else if (sourceValue.startsWith('habit:') && !focusHabits.some((h) => `habit:${h.id}` === sourceValue)) {
      setSourceValue('free');
    }
  }, [sourceValue, focusTasks, focusHabits]);

  const active = timer.phase !== 'idle';
  const isBreak = timer.phase === 'short_break' || timer.phase === 'long_break';
  const longBreak = timer.phase === 'long_break';
  const paused = timer.run_state === 'paused';
  const remaining = remainingMsOf(timer, now);
  const total = totalMsOf(timer);
  const clock = formatClock(remaining);
  const totalMinutes = Math.max(1, Math.round(total / 60000));
  const every = timer.long_break_every;
  const filled = Math.min(every, timer.cycle_count);
  const pendingBreak = !active && timer.break_pending && timer.next_break_type;
  const pendingLong = timer.next_break_type === 'long';
  const pendingMinutes = timer.next_break_minutes || (pendingLong ? settings.long_break_minutes : settings.short_break_minutes);

  const startFocus = () => {
    if (sourceValue.startsWith('task:')) {
      const id = sourceValue.slice(5);
      void run(() => api.focus.start({ sourceType: 'task', sourceId: id }));
    } else if (sourceValue.startsWith('habit:')) {
      const id = sourceValue.slice(6);
      void run(() => api.focus.start({ sourceType: 'habit', sourceId: id }));
    } else {
      void run(() => api.focus.start({ sourceType: 'free' }));
    }
  };

  const startBreak = () => {
    if (!timer.next_break_type) return;
    void run(() => api.focus.startBreak(timer.next_break_type as 'short' | 'long'));
  };

  const togglePause = () => {
    void run(() => (paused ? api.focus.resume() : api.focus.pause()));
  };

  const handleAbandon = async () => {
    const ok = await confirm({
      title: '放弃本轮专注？',
      message: '放弃后本轮不计入专注记录与统计，当前循环进度也会保持原样。',
      confirmLabel: '放弃本轮',
      danger: true,
    });
    if (ok) await run(() => api.focus.abandon());
  };

  const handleSkipBreak = () => {
    void run(() => api.focus.skipBreak());
  };

  const stageTitle = active
    ? isBreak
      ? longBreak
        ? '好好长休一会儿'
        : '短暂休息一下'
      : timer.source_title || '自由专注'
    : pendingBreak
      ? '该休息一下了'
      : '现在，专注一件事';

  const stageDesc = active
    ? isBreak
      ? paused
        ? '休息已暂停，点击继续回到休息计时。'
        : `离开屏幕，起身活动一下。这段休息共 ${totalMinutes} 分钟，跳过或结束后再开始下一轮。`
      : paused
        ? '专注已暂停。准备好后点击继续，计时会从暂停处接着走。'
        : `第 ${Math.min(every, timer.cycle_count + 1)} / ${every} 轮，共 ${totalMinutes} 分钟。保持专注，其他事情等会儿再说。`
    : pendingBreak
      ? `你刚完成了一轮专注。建议${pendingLong ? '长休' : '短休'} ${pendingMinutes} 分钟，让注意力缓一缓；也可以直接继续新的专注。`
      : `选择一件今日任务，或者用自由专注进入状态。默认 ${settings.focus_minutes} 分钟专注、${settings.short_break_minutes} 分钟短休，每 ${every} 轮进入 ${settings.long_break_minutes} 分钟长休。`;

  const kicker = active ? (isBreak ? (longBreak ? '长休息' : '短暂休息') : paused ? '专注已暂停' : '专注中') : pendingBreak ? '等待休息' : '准备开始';
  const idleRingMs = (pendingBreak ? pendingMinutes : settings.focus_minutes) * 60000;
  const idleRingClock = formatClock(idleRingMs);
  const sourceLabel = pendingBreak ? '或者，继续下一轮专注' : '选择专注对象';

  return (
    <div className="page page-focus">
      <div className="page-head">
        <div className="page-head-left">
          <div className="page-kicker">专注 · 番茄工作法</div>
          <h1 className="page-title">专注</h1>
          <p className="page-sub">一次只做一件事，把注意力放回当下。</p>
        </div>
        <div className="page-actions">
          {active && (
            <button type="button" className="btn btn-secondary" onClick={openFocusView}>
              <Icon name="target" size={15} />
              进入专注视图
            </button>
          )}
        </div>
      </div>

      <section className="focus-stage" aria-label="专注计时器">
        <div className="focus-stage-grid">
          <div className="focus-stage-left">
            <TimerRing
              remainingMs={active ? remaining : idleRingMs}
              totalMs={active ? total : idleRingMs}
              display={active ? clock : idleRingClock}
              variant={active ? (isBreak ? 'break' : 'focus') : pendingBreak ? 'break' : 'focus'}
              paused={active && paused}
              size="lg"
              onLight={false}
              subLabel={
                active
                  ? isBreak
                    ? `${totalMinutes} 分钟`
                    : `第 ${Math.min(every, timer.cycle_count + 1)} / ${every} 轮`
                  : pendingBreak
                    ? `建议${pendingLong ? '长休' : '短休'}`
                    : '准备就绪'
              }
            />
          </div>

          <div className="focus-stage-right">
            <div className={cx('focus-phase-kicker', isBreak && 'break')}>{kicker}</div>
            <h2 className="focus-stage-title">{stageTitle}</h2>
            <p className="focus-stage-desc">{stageDesc}</p>

            {!active && pendingBreak && (
              <div className="focus-break-banner">
                <div className="focus-break-banner-text">
                  {pendingLong ? '完成了一轮专注循环' : '完成了一轮专注'}，建议{pendingLong ? '长休' : '短休'} {pendingMinutes} 分钟。
                </div>
                <button type="button" className="stage-btn" onClick={startBreak}>
                  <Icon name="coffee" size={14} />
                  开始{pendingLong ? '长休' : '短休'}
                </button>
              </div>
            )}

            {!active && (
              <>
                <div className="source-picker">
                  <label className="source-picker-label" htmlFor="focus-source-select">
                    {sourceLabel}
                  </label>
                  <select
                    id="focus-source-select"
                    className="source-select"
                    value={sourceValue}
                    onChange={(event) => setSourceValue(event.target.value)}
                  >
                    <option value="free">自由专注 · {settings.focus_minutes} 分钟</option>
                    {focusTasks.length > 0 && (
                      <optgroup label="今日未完成任务">
                        {focusTasks.map((task) => (
                          <option key={task.id} value={`task:${task.id}`}>
                            {task.title}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {focusHabits.length > 0 && (
                      <optgroup label="可专注打卡的习惯">
                        {focusHabits.map((habit) => (
                          <option key={habit.id} value={`habit:${habit.id}`}>
                            {habit.name} · 专注打卡
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>
                <div className="focus-controls-row">
                  <button type="button" className="stage-btn primary" onClick={startFocus}>
                    <Icon name="play" size={14} />
                    {pendingBreak ? '继续新一轮专注' : '开始专注'}
                  </button>
                  <button type="button" className="stage-btn on-paper" onClick={() => setTab('today')}>
                    去今天页看看
                  </button>
                </div>
              </>
            )}

            {active && (
              <div className="focus-controls-row">
                <button type="button" className="stage-btn primary" onClick={togglePause}>
                  <Icon name={paused ? 'play' : 'pause'} size={14} />
                  {isBreak ? (paused ? '继续休息' : '暂停休息') : paused ? '继续专注' : '暂停'}
                </button>
                <button type="button" className="stage-btn on-paper" onClick={openFocusView}>
                  <Icon name="target" size={14} />
                  专注视图
                </button>
                {isBreak ? (
                  <button type="button" className="stage-btn on-paper" onClick={handleSkipBreak}>
                    <Icon name="skip" size={14} />
                    跳过休息
                  </button>
                ) : (
                  <button type="button" className="stage-btn on-paper" onClick={handleAbandon}>
                    <Icon name="x" size={14} />
                    放弃本轮
                  </button>
                )}
              </div>
            )}

            <div className="cycle-block">
              <div className="cycle-label-row">
                <span>
                  本轮循环 · {filled} / {every} 轮
                </span>
                <span>每 {every} 轮长休 {settings.long_break_minutes} 分钟</span>
              </div>
              <div className="cycle-dots" aria-label={`本轮循环已完成 ${filled} / ${every} 轮`}>
                {Array.from({ length: every }, (_, index) => (
                  <span
                    key={index}
                    className={cx(
                      'cycle-dot',
                      index < filled && 'filled',
                      longBreak && 'long',
                      active && !isBreak && index === timer.cycle_count && 'current'
                    )}
                  />
                ))}
              </div>
            </div>

            <div className="focus-stage-hint">
              <span>
                <Icon name="monitor" size={12} />
                窗口关闭后计时仍在后台继续
              </span>
              <span>
                <Icon name="coffee" size={12} />
                完成专注后提醒你休息
              </span>
              <span>
                <Icon name="habit" size={12} />
                可绑定任务或习惯打卡
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="panel sessions-panel" aria-label="今日专注记录">
        <div className="panel-head">
          <h2 className="panel-title">
            今日专注记录
            <span className="panel-count">{focus.today_sessions.length} 条</span>
          </h2>
          <span className="panel-sub">
            今日累计 {focus.today_minutes} 分钟 · {focus.today_rounds} 轮完成
          </span>
        </div>
        {focus.today_sessions.length > 0 ? (
          <div>
            {focus.today_sessions.map((session) => (
              <div key={session.id} className={cx('session-row', session.status === 'aborted' && 'aborted')}>
                <span className="session-dot" />
                <div className="session-info">
                  <div className="session-title">{session.source_title || '自由专注'}</div>
                  <div className="session-sub">
                    {formatTime(session.started_at)} – {formatTime(session.ended_at)} · 计划{' '}
                    {Math.max(1, Math.round(session.planned_seconds / 60))} 分钟
                  </div>
                </div>
                <span className="session-duration">{formatClock(session.actual_seconds * 1000)}</span>
                <span className={cx('status-tag', session.status === 'aborted' ? 'aborted' : 'completed')}>
                  {session.status === 'aborted' ? '已放弃' : '已完成'}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <div className="empty-icon">
              <Icon name="timer" size={24} />
            </div>
            <p className="empty-title">今天还没有专注记录</p>
            <p className="empty-text">完成一轮专注后，会在这里留下一条记录。放弃的轮次也会显示，但不计入统计。</p>
          </div>
        )}
      </section>
    </div>
  );
}
