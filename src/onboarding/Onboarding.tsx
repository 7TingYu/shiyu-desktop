import { useState } from 'react';
import { api } from '../api';
import { Icon } from '../components/Icons';
import { useApp } from '../context';
import { cx, errorMessage } from '../utils';

type PresetKey = 'classic' | 'deep';

const PRESETS: Record<
  PresetKey,
  { name: string; desc: string; focus_minutes: number; short_break_minutes: number; long_break_minutes: number; long_break_every: number; numbers: string[] }
> = {
  classic: {
    name: '经典番茄',
    desc: '适合大多数日常工作与学习，张弛有度。',
    focus_minutes: 25,
    short_break_minutes: 5,
    long_break_minutes: 15,
    long_break_every: 4,
    numbers: ['专注 25 分钟', '短休 5 分钟', '长休 15 分钟', '每 4 轮长休'],
  },
  deep: {
    name: '深度专注',
    desc: '适合写作、编程等需要长时间沉浸的任务。',
    focus_minutes: 50,
    short_break_minutes: 10,
    long_break_minutes: 20,
    long_break_every: 3,
    numbers: ['专注 50 分钟', '短休 10 分钟', '长休 20 分钟', '每 3 轮长休'],
  },
};

const STEP_CONTENT = [
  {
    title: '欢迎来到时屿，把一天放回自己的节奏。',
    sub: '时屿把待办、番茄专注与习惯打卡放在同一个工作台里：想做的事、专注去做、每天坚持，彼此关联又互不打扰。',
  },
  {
    title: '先选一个专注节奏。',
    sub: '经典番茄适合日常推进，深度专注适合需要沉浸的任务。之后都可以在设置里随时微调。',
  },
  {
    title: '从一件小事开始。',
    sub: '可以现在就创建第一个习惯或今日任务，也可以先跳过，稍后再添加。',
  },
];

export function Onboarding() {
  const { snapshot, toast } = useApp();
  const [step, setStep] = useState(0);
  const [preset, setPreset] = useState<PresetKey>('classic');
  const [habitName, setHabitName] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [createdHabit, setCreatedHabit] = useState<string | null>(null);
  const [createdTask, setCreatedTask] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const content = STEP_CONTENT[step];
  const presetConfig = PRESETS[preset];

  const presetPatch = {
    focus_minutes: presetConfig.focus_minutes,
    short_break_minutes: presetConfig.short_break_minutes,
    long_break_minutes: presetConfig.long_break_minutes,
    long_break_every: presetConfig.long_break_every,
  };

  const finish = async (mode: 'start' | 'skip-preset' | 'start-with-preset') => {
    if (busy) return;
    setBusy(true);
    try {
      if (mode === 'start') {
        await api.settings.update({ onboarded: true });
      } else if (mode === 'skip-preset') {
        await api.settings.update({ ...presetPatch, onboarded: true });
      } else {
        const cleanHabit = habitName.trim();
        if (cleanHabit && !createdHabit) {
          await api.habits.create({
            name: cleanHabit,
            icon: 'book',
            color: '#e2553c',
            scheduleType: 'daily',
            weekdays: [],
            focusEnabled: true,
            reminderTime: null,
          });
          setHabitName('');
          setCreatedHabit(cleanHabit);
        }
        const cleanTask = taskTitle.trim();
        if (cleanTask && !createdTask) {
          await api.tasks.create({
            title: cleanTask,
            note: '',
            planDate: snapshot.today,
            priority: 0,
          });
          setTaskTitle('');
          setCreatedTask(cleanTask);
        }
        await api.settings.update({ ...presetPatch, onboarded: true });
      }
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddHabit = async () => {
    const clean = habitName.trim();
    if (!clean || busy) return;
    setBusy(true);
    try {
      await api.habits.create({
        name: clean,
        icon: 'book',
        color: '#e2553c',
        scheduleType: 'daily',
        weekdays: [],
        focusEnabled: true,
        reminderTime: null,
      });
      setHabitName('');
      setCreatedHabit(clean);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddTask = async () => {
    const clean = taskTitle.trim();
    if (!clean || busy) return;
    setBusy(true);
    try {
      await api.tasks.create({ title: clean, note: '', planDate: snapshot.today, priority: 0 });
      setTaskTitle('');
      setCreatedTask(clean);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="onboarding-backdrop" role="dialog" aria-modal="true" aria-label="欢迎使用时屿">
      <div className="onboard-card">
        <div className="onboard-hero">
          <div className="onboard-brand-row">
            <span className="onboard-brand">
              <span className="onboard-brand-mark" aria-hidden="true" />
              时屿 Shiyu
            </span>
            <span className="onboard-step-label">第 {step + 1} 步 / 共 3 步</span>
          </div>
          <h1 className="onboard-title">{content.title}</h1>
          <p className="onboard-sub">{content.sub}</p>
        </div>

        <div className="onboard-body">
          {step === 0 && (
            <>
              <div className="onboard-pillars">
                <div className="onboard-pillar">
                  <div className="onboard-pillar-icon" style={{ color: 'var(--tomato-deep)' }}>
                    <Icon name="list" size={16} />
                  </div>
                  <b>待办</b>
                  <span>收集想法、安排计划日期，过期未完成自动顺延到今天。</span>
                </div>
                <div className="onboard-pillar">
                  <div className="onboard-pillar-icon" style={{ color: 'var(--amber)' }}>
                    <Icon name="timer" size={16} />
                  </div>
                  <b>番茄专注</b>
                  <span>选一个任务开始专注，隐藏在托盘也会继续计时，结束后提醒休息。</span>
                </div>
                <div className="onboard-pillar">
                  <div className="onboard-pillar-icon" style={{ color: 'var(--moss)' }}>
                    <Icon name="habit" size={16} />
                  </div>
                  <b>习惯打卡</b>
                  <span>设置每天或每周的习惯，完成专注可自动完成打卡，连续天数看得见。</span>
                </div>
              </div>
              <div className="onboard-local-note">
                <Icon name="folder" size={14} />
                本地优先：所有数据只保存在这台电脑，不需要账号，也不会上传云端。
              </div>
            </>
          )}

          {step === 1 && (
            <div className="preset-grid">
              {(Object.keys(PRESETS) as PresetKey[]).map((key) => {
                const item = PRESETS[key];
                return (
                  <button
                    key={key}
                    type="button"
                    className={cx('preset-card', preset === key && 'active')}
                    onClick={() => setPreset(key)}
                    aria-pressed={preset === key}
                  >
                    <div className="preset-name">{item.name}</div>
                    <div className="preset-desc">{item.desc}</div>
                    <div className="preset-numbers">
                      {item.numbers.map((text) => (
                        <span key={text} className="preset-number">
                          {text}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {step === 2 && (
            <>
              <div className="onboard-forms">
                <div className="mini-create">
                  <div className="mini-create-title">
                    <Icon name="habit" size={14} />
                    第一个习惯
                  </div>
                  {createdHabit ? (
                    <div className="callout-soft moss" style={{ padding: '8px 10px', fontSize: 11 }}>
                      <Icon name="check" size={13} />
                      <span>已创建「{createdHabit}」，并开启专注打卡。</span>
                    </div>
                  ) : (
                    <form
                      className="mini-create-row"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void handleAddHabit();
                      }}
                    >
                      <input
                        className="input"
                        type="text"
                        value={habitName}
                        maxLength={30}
                        placeholder="例如：睡前阅读"
                        aria-label="第一个习惯名称"
                        onChange={(event) => setHabitName(event.target.value)}
                      />
                      <button type="submit" className="btn btn-soft" disabled={!habitName.trim() || busy}>
                        添加
                      </button>
                    </form>
                  )}
                  <div className="mini-create-hint">默认每天、开启专注打卡，之后可在打卡页修改图标、计划与提醒。</div>
                </div>

                <div className="mini-create">
                  <div className="mini-create-title">
                    <Icon name="list" size={14} />
                    今日任务
                  </div>
                  {createdTask ? (
                    <div className="callout-soft moss" style={{ padding: '8px 10px', fontSize: 11 }}>
                      <Icon name="check" size={13} />
                      <span>已添加今日任务「{createdTask}」。</span>
                    </div>
                  ) : (
                    <form
                      className="mini-create-row"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void handleAddTask();
                      }}
                    >
                      <input
                        className="input"
                        type="text"
                        value={taskTitle}
                        maxLength={120}
                        placeholder="例如：整理本周计划"
                        aria-label="今日任务标题"
                        onChange={(event) => setTaskTitle(event.target.value)}
                      />
                      <button type="submit" className="btn btn-soft" disabled={!taskTitle.trim() || busy}>
                        添加
                      </button>
                    </form>
                  )}
                  <div className="mini-create-hint">添加到今天的待办；不填写也可以直接开始，稍后再添加。</div>
                </div>
              </div>
            </>
          )}

          <div className="onboard-foot">
            <div className="onboard-dots" aria-label={`第 ${step + 1} 步，共 3 步`}>
              {[0, 1, 2].map((index) => (
                <span key={index} className={cx('onboard-dot', step === index && 'active')} />
              ))}
            </div>
            <div className="onboard-foot-right">
              {step === 0 && (
                <>
                  <button type="button" className="btn btn-ghost" onClick={() => void finish('start')} disabled={busy}>
                    直接开始使用
                  </button>
                  <button type="button" className="btn btn-primary" onClick={() => setStep(1)}>
                    下一步
                    <Icon name="chevron-right" size={15} />
                  </button>
                </>
              )}
              {step === 1 && (
                <>
                  <button type="button" className="btn btn-ghost" onClick={() => setStep(0)} disabled={busy}>
                    上一步
                  </button>
                  <button type="button" className="btn btn-primary" onClick={() => setStep(2)} disabled={busy}>
                    下一步
                    <Icon name="chevron-right" size={15} />
                  </button>
                </>
              )}
              {step === 2 && (
                <>
                  <button type="button" className="btn btn-ghost" onClick={() => setStep(1)} disabled={busy}>
                    上一步
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => void finish('skip-preset')} disabled={busy}>
                    跳过并进入
                  </button>
                  <button type="button" className="btn btn-primary" onClick={() => void finish('start-with-preset')} disabled={busy}>
                    开始使用时屿
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
