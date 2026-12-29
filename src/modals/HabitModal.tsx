import { useState } from 'react';
import { api } from '../api';
import { useApp } from '../context';
import type { HabitInput, HabitView } from '../types';
import { cx, errorMessage, WEEKDAY_SHORT } from '../utils';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';

interface HabitModalProps {
  habit?: HabitView | null;
  onClose: () => void;
}

const ICON_OPTIONS = ['book', 'water', 'run', 'stretch', 'moon', 'sun', 'pencil', 'code', 'music', 'heart', 'leaf', 'apple'];
const ICON_LABELS: Record<string, string> = {
  book: '阅读',
  water: '喝水',
  run: '运动',
  stretch: '拉伸',
  moon: '睡眠',
  sun: '早起',
  pencil: '写作',
  code: '编程',
  music: '音乐',
  heart: '健康',
  leaf: '冥想',
  apple: '饮食',
};
const COLOR_OPTIONS = [
  { value: '#e2553c', name: '番茄红' },
  { value: '#3c6854', name: '苔绿' },
  { value: '#d99a32', name: '琥珀' },
  { value: '#3e7694', name: '海蓝' },
  { value: '#8c5e7d', name: '梅紫' },
  { value: '#9b6b4f', name: '陶棕' },
];
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];

export function HabitModal({ habit, onClose }: HabitModalProps) {
  const { snapshot, confirm } = useApp();
  const editing = !!habit;
  const [name, setName] = useState(habit?.name ?? '');
  const [icon, setIcon] = useState(habit?.icon ?? 'book');
  const [color, setColor] = useState(habit?.color ?? COLOR_OPTIONS[0].value);
  const [scheduleType, setScheduleType] = useState<'daily' | 'weekdays'>(habit?.schedule_type ?? 'daily');
  const [weekdays, setWeekdays] = useState<number[]>(habit?.weekdays?.length ? habit.weekdays : [1, 2, 3, 4, 5]);
  const [focusEnabled, setFocusEnabled] = useState(habit?.focus_enabled ?? false);
  const [reminderEnabled, setReminderEnabled] = useState(!!habit?.reminder_time);
  const [reminderTime, setReminderTime] = useState(habit?.reminder_time ?? '20:00');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const toggleWeekday = (day: number) => {
    setWeekdays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b)));
  };

  const save = async () => {
    const cleanName = name.trim();
    if (!cleanName) {
      setError('请输入习惯名称。');
      return;
    }
    if (cleanName.length > 30) {
      setError('习惯名称最多 30 个字符。');
      return;
    }
    if (scheduleType === 'weekdays' && weekdays.length === 0) {
      setError('每周指定日至少需要选择一天。');
      return;
    }
    if (reminderEnabled && !/^([01]\d|2[0-3]):[0-5]\d$/.test(reminderTime)) {
      setError('请选择有效的提醒时间。');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const input: HabitInput = {
        name: cleanName,
        icon,
        color,
        scheduleType,
        weekdays: scheduleType === 'weekdays' ? weekdays : [],
        focusEnabled,
        reminderTime: reminderEnabled ? reminderTime : null,
      };
      if (habit) await api.habits.update(habit.id, input);
      else await api.habits.create(input);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleArchive = async () => {
    if (!habit) return;
    setBusy(true);
    setError('');
    try {
      if (habit.archived_at) await api.habits.unarchive(habit.id);
      else await api.habits.archive(habit.id);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!habit) return;
    const ok = await confirm({
      title: '删除这个习惯？',
      message: '删除后该习惯的全部打卡记录将一并删除且无法恢复；相关专注记录会保留，但不再关联此习惯。',
      confirmLabel: '删除习惯',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    setError('');
    try {
      await api.habits.remove(habit.id);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const archived = !!habit?.archived_at;

  return (
    <Modal
      title={editing ? '编辑习惯' : '新建习惯'}
      subtitle={editing ? '调整打卡计划或专注打卡设置。' : '从一件小事开始，让坚持变得看得见。'}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <div className="modal-foot-left">
            {editing && (
              <>
                <button type="button" className="btn btn-ghost btn-sm" onClick={handleArchive} disabled={busy}>
                  <Icon name={archived ? 'restore' : 'archive'} size={14} />
                  {archived ? '恢复习惯' : '归档'}
                </button>
                <button type="button" className="btn btn-danger btn-sm" onClick={handleDelete} disabled={busy}>
                  <Icon name="trash" size={14} />
                  删除
                </button>
              </>
            )}
          </div>
          <div className="modal-foot-right">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
              取消
            </button>
            <button type="submit" form="habit-form" className="btn btn-primary" disabled={busy}>
              {editing ? '保存修改' : '创建习惯'}
            </button>
          </div>
        </>
      }
    >
      <form
        id="habit-form"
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
          <label className="field-label" htmlFor="habit-name-input">
            习惯名称
          </label>
          <input
            id="habit-name-input"
            className="input"
            data-autofocus
            type="text"
            value={name}
            maxLength={30}
            placeholder="例如：睡前阅读、喝够 8 杯水"
            onChange={(event) => setName(event.target.value)}
          />
        </div>

        <div className="form-row-2">
          <div className="field">
            <span className="field-label">图标</span>
            <div className="habit-icon-grid" role="group" aria-label="习惯图标">
              {ICON_OPTIONS.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={cx('icon-pick', icon === item && 'active')}
                  onClick={() => setIcon(item)}
                  title={ICON_LABELS[item]}
                  aria-label={ICON_LABELS[item]}
                  aria-pressed={icon === item}
                >
                  <Icon name={item} size={19} />
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span className="field-label">主题色</span>
            <div className="color-row" role="group" aria-label="习惯颜色" style={{ paddingTop: 2 }}>
              {COLOR_OPTIONS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className={cx('color-pick', color === item.value && 'active')}
                  style={{ background: item.value, color: item.value }}
                  onClick={() => setColor(item.value)}
                  title={item.name}
                  aria-label={item.name}
                  aria-pressed={color === item.value}
                >
                  {color === item.value && <Icon name="check" size={14} strokeWidth={2.8} />}
                </button>
              ))}
            </div>
            <span className="field-hint" style={{ marginTop: 8, display: 'block' }}>
              颜色用于习惯图标与月历打卡标记。
            </span>
          </div>
        </div>

        <div className="field">
          <span className="field-label">打卡计划</span>
          <div className="segmented" role="group" aria-label="打卡计划">
            <button
              type="button"
              className={cx(scheduleType === 'daily' && 'active')}
              onClick={() => setScheduleType('daily')}
              aria-pressed={scheduleType === 'daily'}
            >
              每天
            </button>
            <button
              type="button"
              className={cx(scheduleType === 'weekdays' && 'active')}
              onClick={() => setScheduleType('weekdays')}
              aria-pressed={scheduleType === 'weekdays'}
            >
              每周指定日
            </button>
          </div>
          {scheduleType === 'weekdays' && (
            <div className="weekday-picks" style={{ marginTop: 8 }} role="group" aria-label="选择每周打卡日">
              {WEEKDAYS.map((day) => (
                <button
                  key={day}
                  type="button"
                  className={cx('weekday-pick', weekdays.includes(day) && 'active')}
                  onClick={() => toggleWeekday(day)}
                  aria-pressed={weekdays.includes(day)}
                  aria-label={`周${WEEKDAY_SHORT[day - 1]}`}
                >
                  {WEEKDAY_SHORT[day - 1]}
                </button>
              ))}
            </div>
          )}
          <span className="field-hint">修改打卡计划后，历史连续天数将按新计划重新计算。</span>
        </div>

        <div className="field">
          <div className="switch-line">
            <div className="switch-line-text">
              <span className="switch-line-title">专注打卡</span>
              <span className="switch-line-desc">开启后，完成一轮绑定此习惯的专注，就会自动完成当天打卡。</span>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                checked={focusEnabled}
                onChange={(event) => setFocusEnabled(event.target.checked)}
                aria-label="开启专注打卡"
              />
              <span className="switch-track" />
            </label>
          </div>
        </div>

        <div className="field">
          <div className="switch-line">
            <div className="switch-line-text">
              <span className="switch-line-title">每日提醒</span>
              <span className="switch-line-desc">到点且当天尚未打卡时提醒一次，不重复催促。</span>
            </div>
            <div className="settings-control">
              {reminderEnabled && (
                <input
                  type="time"
                  className="input time-input"
                  value={reminderTime}
                  onChange={(event) => setReminderTime(event.target.value)}
                  aria-label="提醒时间"
                />
              )}
              <label className="switch">
                <input
                  type="checkbox"
                  checked={reminderEnabled}
                  onChange={(event) => setReminderEnabled(event.target.checked)}
                  aria-label="开启每日提醒"
                />
                <span className="switch-track" />
              </label>
            </div>
          </div>
          {reminderEnabled && !snapshot.settings.notifications_enabled && (
            <span className="field-hint" style={{ color: 'var(--amber)' }}>
              系统通知当前已关闭，提醒不会弹出；可在「设置 → 专注」中重新开启。
            </span>
          )}
        </div>
      </form>
    </Modal>
  );
}
