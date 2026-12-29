import { api } from '../api';
import { useApp } from '../context';
import { cx, formatClock, remainingMsOf, totalMsOf } from '../utils';
import { Icon } from './Icons';
import { TimerRing } from './TimerRing';

export function FocusView() {
  const { snapshot, now, closeFocusView, run, confirm } = useApp();
  const { timer } = snapshot;
  if (timer.phase === 'idle') return null;

  const isBreak = timer.phase === 'short_break' || timer.phase === 'long_break';
  const paused = timer.run_state === 'paused';
  const remaining = remainingMsOf(timer, now);
  const total = totalMsOf(timer);
  const clock = formatClock(remaining);
  const totalMinutes = Math.max(1, Math.round(total / 60000));
  const every = timer.long_break_every;
  const dots = Array.from({ length: every }, (_, index) => index);
  const longBreak = timer.phase === 'long_break';
  const filled = isBreak ? (longBreak ? every : timer.cycle_count) : timer.cycle_count;
  const roundsDone = Math.min(every, filled);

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

  const phaseName = longBreak ? '长休息' : '短暂休息';
  const tagText = isBreak ? phaseName : paused ? '专注已暂停' : '专注中';

  return (
    <div className="focus-overlay" role="dialog" aria-modal="true" aria-label="专注视图">
      <header className="focus-view-top">
        <span className="focus-view-brand">
          <span className="focus-view-brand-mark" aria-hidden="true" />
          时屿
        </span>
        <button type="button" className="focus-view-exit" onClick={closeFocusView}>
          <Icon name="x" size={14} />
          退出视图
        </button>
      </header>

      <main className="focus-view-center">
        <div className={cx('focus-view-tag', isBreak && 'break')}>
          <span className={cx('focus-live-dot', paused && !isBreak && 'paused', isBreak && 'break')} />
          {tagText}
        </div>

        <TimerRing
          remainingMs={remaining}
          totalMs={total}
          display={clock}
          variant={isBreak ? 'break' : 'focus'}
          paused={paused}
          size="lg"
          onLight={false}
          subLabel={isBreak || paused ? undefined : `第 ${Math.min(every, timer.cycle_count + 1)} / ${every} 轮`}
        />

        <div className="focus-view-source">{isBreak ? phaseName : timer.source_title || '自由专注'}</div>
        <p className="focus-view-meta">
          {totalMinutes} 分钟 · 今天已完成 {snapshot.focus.today_rounds} 轮专注
        </p>

        {every > 1 && (
          <div className="focus-view-dots" aria-label={`本轮循环已完成 ${roundsDone} / ${every} 轮`}>
            {dots.map((index) => (
              <span
                key={index}
                className={cx(
                  'cycle-dot',
                  index < roundsDone && 'filled',
                  isBreak && 'long',
                  !isBreak && index === timer.cycle_count && 'current'
                )}
              />
            ))}
          </div>
        )}

        <div className="focus-view-actions">
          <button type="button" className="stage-btn primary" onClick={togglePause} autoFocus>
            <Icon name={paused ? 'play' : 'pause'} size={15} />
            {paused ? '继续' : '暂停'}
          </button>
          {isBreak ? (
            <button type="button" className="stage-btn" onClick={handleSkipBreak}>
              <Icon name="skip" size={15} />
              跳过休息
            </button>
          ) : (
            <button type="button" className="stage-btn" onClick={handleAbandon}>
              <Icon name="x" size={15} />
              放弃本轮
            </button>
          )}
        </div>
      </main>

      <div className="focus-view-hint">Space 暂停 / 继续 · Esc 退出视图 · 窗口隐藏后计时仍在后台继续</div>
    </div>
  );
}
