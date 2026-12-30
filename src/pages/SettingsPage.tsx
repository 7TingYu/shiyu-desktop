import { useEffect, useState } from 'react';
import { api } from '../api';
import { Icon } from '../components/Icons';
import { useApp } from '../context';
import { playTone } from '../sound';
import type { Settings, SoundName, ThemeSetting } from '../types';
import { cx } from '../utils';

interface StepperProps {
  value: number;
  min: number;
  max: number;
  unit: string;
  label: string;
  disabled?: boolean;
  onChange: (next: number) => void;
}

function Stepper({ value, min, max, unit, label, disabled, onChange }: StepperProps) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commit = () => {
    const n = Number(draft);
    if (draft.trim() === '' || !Number.isFinite(n)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.max(min, Math.min(max, Math.round(n)));
    setDraft(String(clamped));
    if (clamped !== value) onChange(clamped);
  };

  return (
    <div className="stepper" role="group" aria-label={label}>
      <button
        type="button"
        onClick={() => onChange(value - 1)}
        disabled={disabled || value <= min}
        aria-label={`减少${label}`}
        title={`减少${label}`}
      >
        −
      </button>
      <span className="stepper-value">
        <input
          className="stepper-input"
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={1}
          value={draft}
          disabled={disabled}
          aria-label={label}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              event.currentTarget.blur();
            } else if (event.key === 'Escape') {
              setDraft(String(value));
              event.currentTarget.blur();
            }
          }}
        />
        <small>{unit}</small>
      </span>
      <button
        type="button"
        onClick={() => onChange(value + 1)}
        disabled={disabled || value >= max}
        aria-label={`增加${label}`}
        title={`增加${label}`}
      >
        +
      </button>
    </div>
  );
}

const SOUND_OPTIONS: { value: SoundName; label: string }[] = [
  { value: 'bell', label: '清铃' },
  { value: 'wood', label: '木鱼' },
  { value: 'chime', label: '风铃' },
];

const THEME_OPTIONS: { value: ThemeSetting; label: string; icon: string }[] = [
  { value: 'system', label: '跟随系统', icon: 'monitor' },
  { value: 'light', label: '浅色', icon: 'sun' },
  { value: 'dark', label: '深色', icon: 'moon' },
];

export function SettingsPage() {
  const { snapshot, run, confirm, toast } = useApp();
  const { settings, app_version, data_path, quick_shortcut_available } = snapshot;
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const update = async (patch: Partial<Settings>, key: string) => {
    if (busyKey) return;
    setBusyKey(key);
    try {
      await run(() => api.settings.update(patch));
    } finally {
      setBusyKey(null);
    }
  };

  const stepFocus = (field: 'focus_minutes' | 'short_break_minutes' | 'long_break_minutes' | 'long_break_every' | 'daily_goal_sessions', next: number) => {
    void update({ [field]: next } as Partial<Settings>, field);
  };

  const handleSoundSelect = (next: SoundName) => {
    playTone(next);
    void update({ sound_name: next }, 'sound_name');
  };

  const handleExport = async () => {
    const result = await run(() => api.settings.exportBackup());
    if (result && !result.canceled && result.path) {
      toast(`备份已导出到 ${result.path}`, 'success');
    }
  };

  const handleReset = async () => {
    const first = await confirm({
      title: '清空全部数据？',
      message: '这会删除所有任务、习惯、打卡记录与专注记录，专注时长等设置也会恢复默认。',
      confirmLabel: '继续',
      danger: true,
    });
    if (!first) return;
    const second = await confirm({
      title: '再次确认清空',
      message: '此操作无法撤销。确定要永久删除本机上的全部时屿数据吗？建议先导出备份。',
      confirmLabel: '永久清空',
      danger: true,
    });
    if (!second) return;
    const result = await run(() => api.settings.resetAll());
    if (result !== undefined) toast('全部数据已清空', 'success');
  };

  const busy = busyKey !== null;

  return (
    <div className="page page-settings">
      <div className="page-head">
        <div className="page-head-left">
          <div className="page-kicker">设置 · 偏好</div>
          <h1 className="page-title">设置</h1>
          <p className="page-sub">调整专注节奏、提醒方式与数据管理。所有数据只保存在这台电脑上。</p>
        </div>
      </div>

      <section className="panel settings-group">
        <div className="settings-group-head">
          <h2 className="settings-group-title">
            <Icon name="timer" size={17} />
            专注节奏
          </h2>
          <p className="settings-group-sub">番茄工作法的时长与循环间隔。修改只对下一次新开始的专注生效，进行中的计时不受影响。</p>
        </div>
        <div className="settings-rows">
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-label">专注时长</span>
              <div className="settings-desc">每一轮专注的时长，可直接输入，范围 1–180 分钟；也可在专注页快速自定义。</div>
            </div>
            <div className="settings-control">
              <Stepper
                value={settings.focus_minutes}
                min={1}
                max={180}
                unit="分钟"
                label="专注时长"
                disabled={busy}
                onChange={(next) => stepFocus('focus_minutes', next)}
              />
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-label">短休时长</span>
              <div className="settings-desc">每轮专注后的短暂休息，范围 1–60 分钟。</div>
            </div>
            <div className="settings-control">
              <Stepper
                value={settings.short_break_minutes}
                min={1}
                max={60}
                unit="分钟"
                label="短休时长"
                disabled={busy}
                onChange={(next) => stepFocus('short_break_minutes', next)}
              />
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-label">长休时长</span>
              <div className="settings-desc">完成一组专注循环后的较长休息，范围 1–90 分钟。</div>
            </div>
            <div className="settings-control">
              <Stepper
                value={settings.long_break_minutes}
                min={1}
                max={90}
                unit="分钟"
                label="长休时长"
                disabled={busy}
                onChange={(next) => stepFocus('long_break_minutes', next)}
              />
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-label">长休间隔</span>
              <div className="settings-desc">完成几轮专注后进入一次长休，范围 2–8 轮。</div>
            </div>
            <div className="settings-control">
              <Stepper
                value={settings.long_break_every}
                min={2}
                max={8}
                unit="轮"
                label="长休间隔"
                disabled={busy}
                onChange={(next) => stepFocus('long_break_every', next)}
              />
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-label">每日专注目标</span>
              <div className="settings-desc">今天页会显示目标完成进度，范围 1–12 轮。</div>
            </div>
            <div className="settings-control">
              <Stepper
                value={settings.daily_goal_sessions}
                min={1}
                max={12}
                unit="轮"
                label="每日专注目标"
                disabled={busy}
                onChange={(next) => stepFocus('daily_goal_sessions', next)}
              />
            </div>
          </div>
        </div>
      </section>

      <section className="panel settings-group">
        <div className="settings-group-head">
          <h2 className="settings-group-title">
            <Icon name="bell" size={17} />
            提醒与外观
          </h2>
          <p className="settings-group-sub">专注与休息结束、习惯提醒的方式，以及界面的明暗主题。</p>
        </div>
        <div className="settings-rows">
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-label">提示音</span>
              <div className="settings-desc">专注或休息结束时播放一段轻柔的提示音。</div>
            </div>
            <div className="settings-control">
              {settings.sound_enabled && (
                <>
                  <select
                    className="select settings-select"
                    value={settings.sound_name}
                    onChange={(event) => handleSoundSelect(event.target.value as SoundName)}
                    disabled={busy}
                    aria-label="提示音类型"
                  >
                    {SOUND_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => playTone(settings.sound_name)}
                    title="试听当前提示音"
                  >
                    <Icon name="volume" size={14} />
                    试听
                  </button>
                </>
              )}
              <label className="switch">
                <input
                  type="checkbox"
                  checked={settings.sound_enabled}
                  disabled={busy}
                  onChange={(event) => void update({ sound_enabled: event.target.checked }, 'sound_enabled')}
                  aria-label="开启提示音"
                />
                <span className="switch-track" />
              </label>
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-label">结束提示弹窗</span>
              <div className="settings-desc">专注或休息结束时，在屏幕右下角弹出提示窗（可选择开始休息、查看并结算或稍后）；到点的习惯提醒同时发送系统通知。</div>
            </div>
            <div className="settings-control">
              <label className="switch">
                <input
                  type="checkbox"
                  checked={settings.notifications_enabled}
                  disabled={busy}
                  onChange={(event) => void update({ notifications_enabled: event.target.checked }, 'notifications_enabled')}
                  aria-label="开启结束提示弹窗与系统通知"
                />
                <span className="switch-track" />
              </label>
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-label">界面主题</span>
              <div className="settings-desc">跟随系统时会随 Windows 的浅色 / 深色模式自动切换。</div>
            </div>
            <div className="settings-control">
              <div className="theme-picker" role="group" aria-label="界面主题">
                {THEME_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={cx('theme-option', settings.theme === option.value && 'active')}
                    onClick={() => void update({ theme: option.value }, 'theme')}
                    disabled={busy}
                    aria-pressed={settings.theme === option.value}
                  >
                    <Icon name={option.icon} size={14} />
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="panel settings-group">
        <div className="settings-group-head">
          <h2 className="settings-group-title">
            <Icon name="inbox" size={17} />
            快速收集
          </h2>
          <p className="settings-group-sub">在任何应用里按下快捷键，立刻把想法记进收集箱，不打断当前思路。</p>
        </div>
        <div className="settings-rows">
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-label">全局快捷键</span>
              <div className="settings-desc">关闭主窗口后依然有效。弹出的快速收集窗会直接添加到收集箱。</div>
            </div>
            <div className="settings-control">
              <span className="shortcut-key">Ctrl + Shift + Space</span>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={settings.quick_capture_enabled}
                  disabled={busy}
                  onChange={(event) => void update({ quick_capture_enabled: event.target.checked }, 'quick_capture_enabled')}
                  aria-label="开启全局快速收集"
                />
                <span className="switch-track" />
              </label>
              {settings.quick_capture_enabled && !quick_shortcut_available && (
                <span className="settings-inline-note">
                  快捷键可能已被其他应用占用，注册失败。可以在设置中关闭再开启重试，或直接使用应用内快速添加。
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="panel settings-group">
        <div className="settings-group-head">
          <h2 className="settings-group-title">
            <Icon name="folder" size={17} />
            数据与备份
          </h2>
          <p className="settings-group-sub">数据以本地数据库保存，不联网、不上传。可以随时导出 JSON 备份。</p>
        </div>
        <div className="settings-rows">
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-label">存储位置</span>
              <div className="settings-desc">所有任务、习惯与专注记录都保存在这个文件夹里。</div>
            </div>
            <div className="settings-control">
              <div className="path-box">{data_path || '未知'}</div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void run(() => api.app.openDataFolder())}>
                <Icon name="folder" size={14} />
                打开文件夹
              </button>
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-label">导出备份</span>
              <div className="settings-desc">导出为可读的 JSON 文件，包含任务、习惯、打卡、专注记录与设置。</div>
            </div>
            <div className="settings-control">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleExport()} disabled={busy}>
                <Icon name="download" size={14} />
                导出 JSON
              </button>
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-label">清空全部数据</span>
              <div className="settings-desc">删除所有任务、习惯、打卡与专注记录，并恢复默认设置。操作不可撤销。</div>
            </div>
            <div className="settings-control">
              <button type="button" className="btn btn-danger btn-sm" onClick={() => void handleReset()} disabled={busy}>
                <Icon name="trash" size={14} />
                清空数据
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="panel settings-group">
        <div className="settings-group-head">
          <h2 className="settings-group-title">
            <Icon name="sun" size={17} />
            关于时屿
          </h2>
          <p className="settings-group-sub">把待办、番茄专注与习惯打卡缝合在一起的本地优先 Windows 桌面应用。</p>
        </div>
        <div className="settings-rows">
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-label">版本</span>
              <div className="settings-desc">Windows 桌面版 · 数据仅保存在本机 · Made for focus.</div>
            </div>
            <div className="settings-control">
              <span className="about-version">
                <span className="about-mark">
                  <Icon name="timer" size={14} />
                </span>
                v{app_version}
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
