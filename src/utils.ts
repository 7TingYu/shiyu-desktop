import type { HabitView, TimerView } from './types';

export const WEEKDAY_SHORT = ['一', '二', '三', '四', '五', '六', '日'];
export const WEEKDAY_FULL = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function parseDateStr(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function toDateStr(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function addDays(dateStr: string, delta: number): string {
  const d = parseDateStr(dateStr);
  d.setDate(d.getDate() + delta);
  return toDateStr(d);
}

export function diffDays(fromStr: string, toStr: string): number {
  const [ay, am, ad] = fromStr.split('-').map(Number);
  const [by, bm, bd] = toStr.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

/** Monday = 1 ... Sunday = 7 */
export function weekdayOf(dateStr: string): number {
  const day = parseDateStr(dateStr).getDay();
  return day === 0 ? 7 : day;
}

export function monthOf(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1, 12);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${y} 年 ${m} 月`;
}

export function dateParts(dateStr: string): { y: number; m: number; d: number } {
  const [y, m, d] = dateStr.split('-').map(Number);
  return { y, m, d };
}

export function greetingFor(date: Date): string {
  const h = date.getHours();
  if (h >= 5 && h < 11) return '早上好';
  if (h >= 11 && h < 14) return '中午好';
  if (h >= 14 && h < 18) return '下午好';
  return '晚上好';
}

export function formatDateHeading(today: string): string {
  const { m, d } = dateParts(today);
  return `${m} 月 ${d} 日 · ${WEEKDAY_FULL[weekdayOf(today) - 1]}`;
}

export function formatShortDate(dateStr: string): string {
  const { m, d } = dateParts(dateStr);
  return `${m}/${d}`;
}

export function formatPlanDateLabel(dateStr: string, today: string): string {
  const diff = diffDays(today, dateStr);
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  if (diff === 2) return '后天';
  if (diff === -1) return '昨天';
  return `${dateParts(dateStr).m} 月 ${dateParts(dateStr).d} 日`;
}

export function plannedGroupLabel(dateStr: string, today: string): string {
  const diff = diffDays(today, dateStr);
  const short = formatShortDate(dateStr);
  if (diff === 1) return `明天 · ${short}`;
  if (diff === 2) return `后天 · ${short}`;
  return `${WEEKDAY_FULL[weekdayOf(dateStr) - 1]} · ${short}`;
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`;
}

export function remainingMsOf(timer: TimerView, now: number): number {
  if (timer.phase === 'idle') return 0;
  if (timer.run_state === 'running' && timer.end_at) {
    return Math.max(0, Date.parse(timer.end_at) - now);
  }
  return Math.max(0, timer.remaining_ms || 0);
}

export function totalMsOf(timer: TimerView): number {
  return Math.max(0, (timer.planned_seconds || 0) * 1000);
}

export function minutesOfSeconds(seconds: number): string {
  return `${Math.max(0, Math.round(seconds / 60))} 分钟`;
}

export function priorityLabel(priority: number): string {
  switch (priority) {
    case 3:
      return '高';
    case 2:
      return '中';
    case 1:
      return '低';
    default:
      return '无';
  }
}

export function priorityDotClass(priority: number): string {
  switch (priority) {
    case 3:
      return 'high';
    case 2:
      return 'mid';
    case 1:
      return 'low';
    default:
      return 'none';
  }
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function habitScheduleText(habit: Pick<HabitView, 'schedule_type' | 'weekdays'>): string {
  if (habit.schedule_type === 'daily') return '每天';
  if (!habit.weekdays.length) return '每周';
  return `每周${habit.weekdays.map((d) => WEEKDAY_SHORT[d - 1]).join('、')}`;
}

export function isScheduledOn(habit: Pick<HabitView, 'schedule_type' | 'weekdays'>, dateStr: string): boolean {
  if (habit.schedule_type === 'daily') return true;
  return habit.weekdays.includes(weekdayOf(dateStr));
}

export function formatPercent(rate: number | null): string {
  if (rate === null || Number.isNaN(rate)) return '—';
  return `${Math.round(rate * 100)}%`;
}

export function habitIconBackground(color: string): string {
  return hexToRgba(color, 0.14);
}

export function clampNumber(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  return '操作失败，请稍后重试。';
}
