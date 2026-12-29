import { useEffect, useState } from 'react';
import { api } from '../api';
import { Icon } from '../components/Icons';
import { TaskRow } from '../components/TaskRow';
import { useApp } from '../context';
import type { SmartList } from '../types';
import { addDays, cx, plannedGroupLabel } from '../utils';

const LIST_META: Record<SmartList, { kicker: string; title: string; sub: string; hint: string }> = {
  today: {
    kicker: '待办 · 今天',
    title: '今天的待办',
    sub: '今天到期的、之前顺延过来的，都集中在这里。',
    hint: '过期未完成的任务会自动顺延到今天，并保留原计划日期。',
  },
  inbox: {
    kicker: '待办 · 收集箱',
    title: '收集箱',
    sub: '还没想好什么时候做的事，先放进这里。',
    hint: '未安排日期的任务会留在收集箱，之后可以随时为它安排计划日期。',
  },
  planned: {
    kicker: '待办 · 计划',
    title: '计划清单',
    sub: '按计划日期分组，未来的事心里有数。',
    hint: '按计划日期分组展示；已过期未完成的任务会出现在今天页。',
  },
  completed: {
    kicker: '待办 · 已完成',
    title: '已完成',
    sub: '做完的每一件事，都算数。',
    hint: '按完成时间倒序排列，可随时恢复为未完成。',
  },
};

const LIST_ORDER: SmartList[] = ['today', 'inbox', 'planned', 'completed'];

export function TasksPage() {
  const { snapshot, run, smartList, setSmartList, setTab, openTaskModal } = useApp();
  const { tasks } = snapshot;
  const today = snapshot.today;
  const tomorrow = addDays(today, 1);
  const dayAfter = addDays(today, 2);
  const meta = LIST_META[smartList];

  const [addTitle, setAddTitle] = useState('');
  const [addDate, setAddDate] = useState<string>(tomorrow);
  const [doneOpen, setDoneOpen] = useState(false);

  useEffect(() => {
    setAddDate(smartList === 'planned' ? tomorrow : today);
  }, [smartList, today, tomorrow]);

  const listCounts: Record<SmartList, number> = {
    today: tasks.counts.today_total,
    inbox: tasks.counts.inbox,
    planned: tasks.counts.planned,
    completed: tasks.counts.completed_total,
  };

  const canAdd = smartList !== 'completed';
  const resolvedPlanDate: string | null =
    smartList === 'inbox' ? null : smartList === 'today' ? today : smartList === 'planned' ? addDate || null : null;

  const submitAdd = async () => {
    const clean = addTitle.trim();
    if (!clean) return;
    if (smartList === 'planned' && !resolvedPlanDate) return;
    const result = await run(() =>
      api.tasks.create({ title: clean, note: '', planDate: resolvedPlanDate, priority: 0 })
    );
    if (result !== undefined) setAddTitle('');
  };

  const focusInlineAdd = () => {
    const input = document.querySelector<HTMLInputElement>('[data-inline-add]');
    input?.focus();
  };

  const openNewTask = () => {
    const planDate = smartList === 'planned' ? addDate || tomorrow : smartList === 'today' ? today : null;
    openTaskModal({ defaults: { planDate } });
  };

  const renderEmpty = () => {
    if (smartList === 'today') {
      return (
        <div className="empty-state">
          <div className="empty-icon">
            <Icon name="sun" size={24} />
          </div>
          <p className="empty-title">今天没有待办任务</p>
          <p className="empty-text">把最重要的一件事写下来，从它开始。也可以先去完成一个习惯打卡。</p>
          <div className="empty-actions">
            <button type="button" className="btn btn-soft btn-sm" onClick={focusInlineAdd}>
              <Icon name="plus" size={13} />
              在上方添加
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTab('today')}>
              去今天工作台
            </button>
          </div>
        </div>
      );
    }
    if (smartList === 'inbox') {
      return (
        <div className="empty-state">
          <div className="empty-icon">
            <Icon name="inbox" size={24} />
          </div>
          <p className="empty-title">收集箱是空的</p>
          <p className="empty-text">想到什么先记下来，之后再来整理和安排计划日期。</p>
          <div className="empty-actions">
            <button type="button" className="btn btn-soft btn-sm" onClick={focusInlineAdd}>
              <Icon name="plus" size={13} />
              记一件事
            </button>
          </div>
        </div>
      );
    }
    if (smartList === 'planned') {
      return (
        <div className="empty-state">
          <div className="empty-icon">
            <Icon name="calendar" size={24} />
          </div>
          <p className="empty-title">还没有计划中的任务</p>
          <p className="empty-text">给未来几天安排一点想做的事，它们会按日期自动排好。</p>
          <div className="empty-actions">
            <button type="button" className="btn btn-soft btn-sm" onClick={openNewTask}>
              <Icon name="plus" size={13} />
              安排一件事
            </button>
          </div>
        </div>
      );
    }
    return (
      <div className="empty-state">
        <div className="empty-icon">
          <Icon name="check" size={24} />
        </div>
        <p className="empty-title">还没有已完成的任务</p>
        <p className="empty-text">完成的任务会出现在这里，记录你每一步的进展。</p>
        <div className="empty-actions">
          <button type="button" className="btn btn-soft btn-sm" onClick={() => setSmartList('today')}>
            查看今天待办
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="page page-tasks">
      <div className="page-head">
        <div className="page-head-left">
          <div className="page-kicker">{meta.kicker}</div>
          <h1 className="page-title">{meta.title}</h1>
          <p className="page-sub">{meta.sub}</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-primary" onClick={openNewTask}>
            <Icon name="plus" size={15} />
            新建任务
          </button>
        </div>
      </div>

      <div className="tasks-toolbar">
        <div className="segmented" role="tablist" aria-label="待办清单">
          {LIST_ORDER.map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={smartList === key}
              className={cx(smartList === key && 'active')}
              onClick={() => setSmartList(key)}
            >
              {LIST_META[key].title.replace('的待办', '').replace('清单', '')}
              <span className="seg-count">{listCounts[key]}</span>
            </button>
          ))}
        </div>
        <span className="page-sub" style={{ margin: 0 }}>
          {meta.hint}
        </span>
      </div>

      <section className="panel tasks-panel" aria-label={meta.title}>
        {canAdd && (
          <>
            <form
              className="inline-add tasks-inline-add"
              onSubmit={(event) => {
                event.preventDefault();
                void submitAdd();
              }}
            >
              <span className="inline-add-icon">
                <Icon name="plus" size={17} />
              </span>
              <input
                data-inline-add="true"
                type="text"
                value={addTitle}
                maxLength={120}
                placeholder={
                  smartList === 'inbox'
                    ? '记下一件还没安排日期的事，按回车确认…'
                    : smartList === 'today'
                      ? '添加一项今日任务，按回车确认…'
                      : `添加到 ${addDate === tomorrow ? '明天' : addDate === dayAfter ? '后天' : addDate || '计划'}，按回车确认…`
                }
                aria-label="快速添加任务"
                onChange={(event) => setAddTitle(event.target.value)}
              />
              <span className="inline-add-hint">回车添加</span>
              <button type="submit" className="btn btn-soft btn-sm" disabled={!addTitle.trim()}>
                添加
              </button>
            </form>
            {smartList === 'planned' && (
              <div className="task-date-quick">
                <span>计划日期</span>
                <button
                  type="button"
                  className={cx('chip sm', addDate === tomorrow && 'active')}
                  onClick={() => setAddDate(tomorrow)}
                >
                  明天
                </button>
                <button
                  type="button"
                  className={cx('chip sm', addDate === dayAfter && 'active')}
                  onClick={() => setAddDate(dayAfter)}
                >
                  后天
                </button>
                <input
                  type="date"
                  className="input"
                  value={addDate}
                  min={tomorrow}
                  onChange={(event) => setAddDate(event.target.value)}
                  aria-label="选择计划日期"
                />
              </div>
            )}
          </>
        )}

        {smartList === 'today' && (
          <>
            {tasks.today_incomplete.length > 0 ? (
              <div className="task-list">
                {tasks.today_incomplete.map((task) => (
                  <TaskRow key={task.id} task={task} variant="today" />
                ))}
              </div>
            ) : (
              tasks.today_completed.length === 0 && renderEmpty()
            )}
            {tasks.today_completed.length > 0 && (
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
                    今日已完成 · {tasks.today_completed.length}
                  </span>
                  <span>{doneOpen ? '收起' : '展开'}</span>
                </button>
                {doneOpen && (
                  <div className="task-list today-done-zone">
                    {tasks.today_completed.map((task) => (
                      <TaskRow key={task.id} task={task} variant="completed" />
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {smartList === 'inbox' &&
          (tasks.inbox.length > 0 ? (
            <div className="task-list">
              {tasks.inbox.map((task) => (
                <TaskRow key={task.id} task={task} variant="inbox" />
              ))}
            </div>
          ) : (
            renderEmpty()
          ))}

        {smartList === 'planned' &&
          (tasks.planned_groups.length > 0 ? (
            tasks.planned_groups.map((group) => (
              <div key={group.date} className="planned-group">
                <div className="planned-group-head">
                  <span className="planned-group-title">{plannedGroupLabel(group.date, today)}</span>
                  <span className="planned-group-count">{group.tasks.length} 项</span>
                </div>
                <div className="task-list">
                  {group.tasks.map((task) => (
                    <TaskRow key={task.id} task={task} variant="plan" />
                  ))}
                </div>
              </div>
            ))
          ) : (
            renderEmpty()
          ))}

        {smartList === 'completed' &&
          (tasks.completed.length > 0 ? (
            <div className="task-list">
              {tasks.completed.map((task) => (
                <TaskRow key={task.id} task={task} variant="completed" />
              ))}
            </div>
          ) : (
            renderEmpty()
          ))}
      </section>
    </div>
  );
}
