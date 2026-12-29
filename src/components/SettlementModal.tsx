import { useState } from 'react';
import { api } from '../api';
import { useApp } from '../context';
import type { Settlement } from '../types';
import { cx, formatTime } from '../utils';
import { Icon } from './Icons';
import { Modal } from './Modal';

function habitNote(settlement: Settlement): { tone: 'moss' | 'warn' | 'muted'; text: string } | null {
  const info = settlement.habit_checkin;
  if (!info) return null;
  switch (info.state) {
    case 'success':
      return {
        tone: 'moss',
        text: `已为「${info.name}」完成今日打卡${info.streak ? `，已连续 ${info.streak} 天` : ''}。`,
      };
    case 'manual':
      return {
        tone: 'moss',
        text: `「${info.name}」今日已手动打卡${info.streak ? `，已连续 ${info.streak} 天` : ''}。`,
      };
    case 'archived':
    case 'missing':
      return { tone: 'muted', text: info.reason || '习惯已不可用，本次仅记录专注时长。' };
    case 'not_scheduled':
    case 'none':
    default:
      return { tone: 'warn', text: info.reason || '本次未生成打卡，可在打卡页手动打卡。' };
  }
}

export function SettlementModal() {
  const { snapshot, run } = useApp();
  const settlement = snapshot.settlement;
  const [busy, setBusy] = useState(false);

  if (!settlement) return null;

  const isBreak = settlement.suggested_break.type === 'long' ? '长休' : '短休';
  const minutes = Math.max(1, Math.round(settlement.actual_seconds / 60));
  const note = habitNote(settlement);
  const needAsk = settlement.can_complete_task && !settlement.recovered && settlement.task;
  const taskDone = settlement.task && settlement.task.status === 'done';
  const taskMissing = settlement.source_type === 'task' && !settlement.task;
  const showStartBreak = settlement.can_start_break;

  const act = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const dismiss = () => {
    if (busy) return;
    void act(() => run(() => api.settlement.dismiss()));
  };

  const completeTask = () => {
    void act(() => run(() => api.settlement.completeTask()));
  };

  const startBreak = () => {
    void act(() => run(() => api.focus.startBreak(settlement.suggested_break.type)));
  };

  return (
    <Modal onClose={dismiss} size="sm" className="settlement-modal" showClose={false}>
      <div className="settlement">
        <div className="settlement-badge">
          <Icon name={settlement.recovered ? 'timer' : 'check'} size={28} strokeWidth={2.2} />
        </div>
        <h3 className="settlement-title">{settlement.recovered ? '上一轮专注已完成' : '专注完成'}</h3>
        <p className="settlement-source">{settlement.title}</p>
        <p className="settlement-sub">
          {minutes} 分钟 · {settlement.recovered ? '已计入今日记录' : `${formatTime(settlement.ended_at)} 完成`}
        </p>

        {note && (
          <div className={cx('settlement-note', note.tone === 'warn' && 'warn', note.tone === 'muted' && 'muted')}>
            <Icon name={note.tone === 'moss' ? 'check' : 'flag'} size={15} />
            <span>{note.text}</span>
          </div>
        )}

        {settlement.recovered && settlement.task && (
          <div className="settlement-note">
            <Icon name="timer" size={15} />
            <span>专注时长已计入「{settlement.task.title}」。</span>
          </div>
        )}

        {taskDone && !settlement.recovered && (
          <div className="settlement-note">
            <Icon name="check" size={15} />
            <span>任务已完成，这一轮专注也记入了它的时长。</span>
          </div>
        )}

        {taskMissing && (
          <div className="settlement-note muted">
            <Icon name="trash" size={15} />
            <span>关联任务已被删除，本次仅记录专注时长。</span>
          </div>
        )}

        {needAsk ? (
          <>
            <div className="settlement-ask">
              <p className="settlement-ask-title">这个任务完成了吗？</p>
              <div className="settlement-actions">
                <button type="button" className="btn btn-primary" onClick={completeTask} disabled={busy}>
                  完成任务
                </button>
                <button type="button" className="btn btn-secondary" onClick={dismiss} disabled={busy}>
                  还差一点
                </button>
              </div>
            </div>
            <div className="settlement-break-row">
              <span>下一步建议：{isBreak} {settlement.suggested_break.minutes} 分钟</span>
              {showStartBreak && (
                <button type="button" className="link-btn" onClick={startBreak} disabled={busy}>
                  开始休息
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="settlement-break-row">
              <span>
                {showStartBreak
                  ? `建议${isBreak} ${settlement.suggested_break.minutes} 分钟，让注意力缓一缓。`
                  : `下一轮开始前，记得先${isBreak} ${settlement.suggested_break.minutes} 分钟。`}
              </span>
            </div>
            <div className="settlement-actions">
              {showStartBreak ? (
                <>
                  <button type="button" className="btn btn-moss" onClick={startBreak} disabled={busy}>
                    <Icon name="coffee" size={15} />
                    开始{isBreak}
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={dismiss} disabled={busy}>
                    稍后
                  </button>
                </>
              ) : (
                <button type="button" className="btn btn-secondary" onClick={dismiss} disabled={busy}>
                  知道了
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
