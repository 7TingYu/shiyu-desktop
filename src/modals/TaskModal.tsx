import { useState } from 'react';
import { api } from '../api';
import { useApp } from '../context';
import type { TaskInput, TaskView } from '../types';
import { addDays, cx, errorMessage, priorityLabel } from '../utils';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';

interface TaskModalProps {
  task?: TaskView;
  defaults?: Partial<TaskInput>;
  onClose: () => void;
}

const PRIORITIES = [0, 1, 2, 3];

export function TaskModal({ task, defaults, onClose }: TaskModalProps) {
  const { snapshot, confirm } = useApp();
  const today = snapshot.today;
  const tomorrow = addDays(today, 1);
  const [title, setTitle] = useState(task?.title ?? '');
  const [note, setNote] = useState(task?.note ?? '');
  const [planDate, setPlanDate] = useState(task?.plan_date ?? defaults?.planDate ?? '');
  const [priority, setPriority] = useState<number>(task?.priority ?? defaults?.priority ?? 0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('请输入任务标题。');
      return;
    }
    if (cleanTitle.length > 120) {
      setError('任务标题最多 120 个字符。');
      return;
    }
    if (note.length > 5000) {
      setError('备注最多 5000 个字符。');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const payload: TaskInput = {
        title: cleanTitle,
        note,
        planDate: planDate || null,
        priority,
      };
      if (task) await api.tasks.update(task.id, payload);
      else await api.tasks.create(payload);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!task) return;
    const ok = await confirm({
      title: '删除这条任务？',
      message: '删除后无法恢复，相关专注记录会保留，但不再关联此任务。',
      confirmLabel: '删除任务',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api.tasks.remove(task.id);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={task ? '编辑任务' : '新建任务'}
      subtitle={task ? '调整标题、备注、计划日期或优先级。' : '把要做的事写下来，之后就可以直接开始专注。'}
      onClose={onClose}
      size="md"
      footer={
        <>
          <div className="modal-foot-left">
            {task && (
              <button type="button" className="btn btn-danger btn-sm" onClick={handleDelete} disabled={busy}>
                <Icon name="trash" size={14} />
                删除任务
              </button>
            )}
          </div>
          <div className="modal-foot-right">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
              取消
            </button>
            <button type="submit" form="task-form" className="btn btn-primary" disabled={busy}>
              {task ? '保存修改' : '创建任务'}
            </button>
          </div>
        </>
      }
    >
      <form
        id="task-form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {error && (
          <div className="callout-soft tomato" role="alert" style={{ marginBottom: 14 }}>
            <Icon name="flag" size={15} />
            <span>{error}</span>
          </div>
        )}
        <div className="field">
          <label className="field-label" htmlFor="task-title-input">
            任务标题
          </label>
          <input
            id="task-title-input"
            className={cx('input', error && !title.trim() && 'invalid')}
            data-autofocus
            type="text"
            value={title}
            maxLength={120}
            placeholder="例如：完成产品文档初稿"
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="task-note-input">
            备注 <span className="field-hint">可选</span>
          </label>
          <textarea
            id="task-note-input"
            className="textarea"
            value={note}
            maxLength={5000}
            rows={3}
            placeholder="补充一些上下文，或者写下完成标准…"
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
        <div className="field">
          <span className="field-label">计划日期</span>
          <div className="date-row">
            <input
              className="input"
              type="date"
              value={planDate}
              onChange={(event) => setPlanDate(event.target.value)}
              aria-label="计划日期"
            />
            <button
              type="button"
              className={cx('chip', planDate === '' && 'active')}
              onClick={() => setPlanDate('')}
            >
              无日期
            </button>
            <button
              type="button"
              className={cx('chip', planDate === today && 'active')}
              onClick={() => setPlanDate(today)}
            >
              今天
            </button>
            <button
              type="button"
              className={cx('chip', planDate === tomorrow && 'active')}
              onClick={() => setPlanDate(tomorrow)}
            >
              明天
            </button>
          </div>
          <span className="field-hint">
            {planDate === '' ? '没有计划日期的任务会留在收集箱。' : planDate < today ? '早于今天的日期会在今天页标为「顺延」。' : '任务会出现在计划日期对应的清单中。'}
          </span>
        </div>
        <div className="field">
          <span className="field-label">优先级</span>
          <div className="priority-picker" role="group" aria-label="优先级">
            {PRIORITIES.map((p) => (
              <button
                key={p}
                type="button"
                className={cx('prio-option', priority === p && 'active')}
                data-p={p}
                onClick={() => setPriority(p)}
                aria-pressed={priority === p}
              >
                <span className={`priority-dot ${p === 3 ? 'high' : p === 2 ? 'mid' : p === 1 ? 'low' : 'none'}`} />
                {priorityLabel(p)}
              </button>
            ))}
          </div>
        </div>
      </form>
    </Modal>
  );
}
