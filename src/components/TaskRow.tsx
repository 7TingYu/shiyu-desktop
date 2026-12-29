import type { ReactNode } from 'react';
import { api } from '../api';
import { useApp } from '../context';
import type { TaskView } from '../types';
import {
  cx,
  formatClock,
  formatTime,
  priorityDotClass,
  priorityLabel,
  remainingMsOf,
  dateParts,
} from '../utils';
import { Icon } from './Icons';

interface TaskRowProps {
  task: TaskView;
  variant?: 'today' | 'inbox' | 'plan' | 'completed';
}

const NO_FOCUS_VARIANTS = new Set(['completed']);

export function TaskRow({ task, variant = 'today' }: TaskRowProps) {
  const { snapshot, now, run, openTaskModal, openFocusView } = useApp();
  const { timer } = snapshot;
  const done = task.status === 'done';
  const isActiveTask =
    timer.phase === 'focus' && timer.source_type === 'task' && timer.source_id === task.id && timer.run_state !== 'idle';

  const handleToggle = () => {
    void run(() => api.tasks.setDone(task.id, !done));
  };

  const handleFocus = () => {
    if (isActiveTask) {
      openFocusView();
      return;
    }
    void run(() => api.focus.start({ sourceType: 'task', sourceId: task.id }));
  };

  const metaItems: ReactNode[] = [];

  if (variant === 'today' && !done) {
    if (task.carry_days > 0) {
      metaItems.push(
        <span className="carry-badge" key="carry">
          顺延 {task.carry_days} 天
        </span>
      );
    }
    if (isActiveTask) {
      const rem = remainingMsOf(timer, now);
      metaItems.push(
        <span className="focus-meta live" key="live">
          <Icon name={timer.run_state === 'paused' ? 'pause' : 'timer'} size={11} />
          {timer.run_state === 'paused' ? '专注已暂停' : `专注中 · ${formatClock(rem)}`}
        </span>
      );
    } else if (task.focus_minutes > 0) {
      metaItems.push(
        <span className="focus-meta" key="focus">
          已专注 {task.focus_minutes} 分钟
        </span>
      );
    }
  } else if (variant === 'inbox' || variant === 'plan') {
    if (task.focus_minutes > 0) {
      metaItems.push(
        <span className="focus-meta" key="focus">
          已专注 {task.focus_minutes} 分钟
        </span>
      );
    }
    if (isActiveTask) {
      const rem = remainingMsOf(timer, now);
      metaItems.push(
        <span className="focus-meta live" key="live">
          <Icon name="timer" size={11} />
          专注中 · {formatClock(rem)}
        </span>
      );
    }
  } else if (variant === 'completed' && task.completed_at) {
    const completedDate = new Date(task.completed_at);
    metaItems.push(
      <span key="done-at">
        完成于 {completedDate.getMonth() + 1}/{completedDate.getDate()} {formatTime(task.completed_at)}
      </span>
    );
    if (task.focus_minutes > 0) {
      metaItems.push(
        <span className="focus-meta" key="focus">
          已专注 {task.focus_minutes} 分钟
        </span>
      );
    }
    if (task.plan_date) {
      metaItems.push(
        <span key="plan">原计划 {dateParts(task.plan_date).m} 月 {dateParts(task.plan_date).d} 日</span>
      );
    }
  }

  return (
    <div className={cx('task-row', done && 'done', isActiveTask && 'is-focused')} data-task-id={task.id}>
      <button
        type="button"
        className={cx('checkbox', done && 'checked')}
        onClick={handleToggle}
        aria-label={done ? `恢复任务：${task.title}` : `完成任务：${task.title}`}
        title={done ? '恢复为未完成' : '标记完成'}
      >
        <Icon name="check" size={13} strokeWidth={2.6} />
      </button>
      <div className="task-main">
        <div className="task-title-line">
          <span
            className={cx('priority-dot', priorityDotClass(task.priority))}
            title={`优先级：${priorityLabel(task.priority)}`}
            aria-label={`优先级：${priorityLabel(task.priority)}`}
            role="img"
          />
          <span className="task-title" title={task.title}>
            {task.title}
          </span>
          {task.note.trim() && <span className="task-note-dot" title="有备注" aria-label="有备注" />}
        </div>
        {metaItems.length > 0 && <div className="task-meta">{metaItems}</div>}
      </div>
      <div className="task-actions">
        {!done && !NO_FOCUS_VARIANTS.has(variant) && (
          <button
            type="button"
            className="focus-pill"
            onClick={handleFocus}
            title={isActiveTask ? '进入当前专注' : '开始专注'}
          >
            <Icon name={isActiveTask ? 'timer' : 'play'} size={10} />
            {isActiveTask ? '进行中' : '专注'}
          </button>
        )}
        <button
          type="button"
          className="icon-btn"
          onClick={() => openTaskModal({ task })}
          aria-label={`编辑任务：${task.title}`}
          title="编辑任务"
        >
          <Icon name="edit" size={16} />
        </button>
      </div>
    </div>
  );
}
