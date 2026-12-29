import { api } from '../api';
import { useApp } from '../context';
import { cx, formatClock, remainingMsOf, totalMsOf } from '../utils';
import { Icon } from './Icons';
import { TimerRing } from './TimerRing';

export function FocusCard() {
  const { snapshot, now, run, confirm, setTab, openFocusView } = useApp();
  const { timer } = snapshot;
  const active = timer.phase !== 'idle';
  const isBreak = timer.phase === 'short_break' || timer.phase === 'long_break';
  const paused = timer.run_state === 'paused';
  const remaining = remainingMsOf(timer, now);
  const total = totalMsOf(timer);
  const clock = formatClock(remaining);
  const totalMinutes = Math.round(total / 60000);

  const chipText = (() => {
    if (timer.phase === 'idle') return timer.next_break_type ? '待休息' : '空闲';
    if (paused) return '已暂停';
    if (timer.phase === 'focus') return '专注中';
    return timer.phase === 'short_break' ? '短休中' : '长休中';
  })();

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

  const handleStartBreak = (type: 'short' | 'long') => {
    void run(() => api.focus.startBreak(type));
  };

  const handleFreeFocus = () => {
    void run(() => api.focus.start({ sourceType: 'free' }));
  };

  if (!active) {
    if (timer.next_break_type && timer.next_break_minutes) {
      const long = timer.next_break_type === 'long';
      return (
        <div className="focus-card">
          <div className="focus-card-top">
            <span className="focus-card-label">今日专注</span>
            <span className="focus-state-chip break">待休息</span>
          </div>
          <div className="focus-idle">
            <div className="focus-idle-art break">
              <span>
                <Icon name="coffee" size={25} />
              </span>
            </div>
            <p className="focus-idle-title">该休息一下了</p>
            <p className="focus-idle-text">
              {long ? '完成了一轮专注循环，' : '刚刚完成一轮专注，'}
              {long ? '长休' : '短休'} {timer.next_break_minutes} 分钟，离开屏幕片刻。
            </p>
            <div className="focus-idle-actions">
              <button type="button" className="stage-btn primary" onClick={() => handleStartBreak(timer.next_break_type as 'short' | 'long')}>
                <Icon name="coffee" size={13} />
                开始{long ? '长休' : '短休'}
              </button>
              <button type="button" className="stage-btn soft" onClick={() => setTab('focus')}>
                专注页
              </button>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="focus-card">
        <div className="focus-card-top">
          <span className="focus-card-label">今日专注</span>
          <span className="focus-state-chip">空闲</span>
        </div>
        <div className="focus-idle">
          <div className="focus-idle-art">
            <span>
              <Icon name="play" size={20} />
            </span>
          </div>
          <p className="focus-idle-title">准备好开始了吗？</p>
          <p className="focus-idle-text">选一件事，或先来一轮 {snapshot.settings.focus_minutes} 分钟的自由专注。</p>
          <div className="focus-idle-actions">
            <button type="button" className="stage-btn primary" onClick={handleFreeFocus}>
              自由专注
            </button>
            <button type="button" className="stage-btn soft" onClick={() => setTab('focus')}>
              查看专注
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="focus-card">
      <div className="focus-card-top">
        <span className="focus-card-label">今日专注</span>
        <span className={cx('focus-state-chip', isBreak ? 'break' : !paused && 'live')}>{chipText}</span>
      </div>
      <div className="focus-card-center">
        <TimerRing
          remainingMs={remaining}
          totalMs={total}
          display={clock}
          variant={isBreak ? 'break' : 'focus'}
          paused={paused}
          size="sm"
          onLight={false}
        />
        <div className="focus-source" title={isBreak ? (timer.phase === 'short_break' ? '短暂休息' : '长休息') : timer.source_title || '自由专注'}>
          {isBreak ? (timer.phase === 'short_break' ? '短暂休息' : '长休息') : timer.source_title || '自由专注'}
        </div>
        <div className="focus-sub">
          {isBreak
            ? `放松一下 · ${totalMinutes} 分钟`
            : `第 ${timer.cycle_count + 1} / ${timer.long_break_every} 轮 · ${totalMinutes} 分钟`}
        </div>
      </div>
      <div className="focus-controls">
        <button type="button" className="stage-btn primary" onClick={togglePause}>
          <Icon name={paused ? 'play' : 'pause'} size={11} />
          {paused ? '继续' : '暂停'}
        </button>
        <button type="button" className="stage-btn soft" onClick={openFocusView}>
          专注视图
        </button>
        {isBreak ? (
          <button type="button" className="stage-btn ghost" onClick={handleSkipBreak}>
            跳过
          </button>
        ) : (
          <button type="button" className="stage-btn ghost" onClick={handleAbandon}>
            放弃
          </button>
        )}
      </div>
    </div>
  );
}
