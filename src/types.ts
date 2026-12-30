export type Tab = 'today' | 'tasks' | 'focus' | 'habits' | 'settings';
export type SmartList = 'inbox' | 'today' | 'planned' | 'completed';
export type ThemeSetting = 'system' | 'light' | 'dark';
export type SoundName = 'bell' | 'wood' | 'chime';

export interface Settings {
  focus_minutes: number;
  short_break_minutes: number;
  long_break_minutes: number;
  long_break_every: number;
  sound_enabled: boolean;
  sound_name: SoundName;
  notifications_enabled: boolean;
  quick_capture_enabled: boolean;
  daily_goal_sessions: number;
  theme: ThemeSetting;
  onboarded: boolean;
  schema_version: number;
}

export interface TaskView {
  id: string;
  title: string;
  note: string;
  plan_date: string | null;
  priority: number;
  status: 'todo' | 'done';
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  focus_seconds: number;
  focus_minutes: number;
  focus_rounds: number;
  carry_days: number;
}

export interface TaskCounts {
  inbox: number;
  today_incomplete: number;
  today_completed: number;
  today_total: number;
  planned: number;
  open_total: number;
  completed_total: number;
}

export interface HabitView {
  id: string;
  name: string;
  icon: string;
  color: string;
  schedule_type: 'daily' | 'weekdays';
  weekdays: number[];
  focus_enabled: boolean;
  reminder_time: string | null;
  last_reminded_date: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  scheduled_today: boolean;
  checked_today: boolean;
  checkin_source: 'manual' | 'focus' | null;
  current_streak: number;
  longest_streak: number;
}

export interface HabitsBucket {
  today: HabitView[];
  rest: HabitView[];
  archived: HabitView[];
  today_total: number;
  today_done: number;
}

export type TimerPhase = 'idle' | 'focus' | 'short_break' | 'long_break';
export type RunState = 'idle' | 'running' | 'paused';

export interface TimerView {
  phase: TimerPhase;
  run_state: RunState;
  session_id: string | null;
  source_type: 'task' | 'habit' | 'free' | null;
  source_id: string | null;
  source_title: string;
  planned_seconds: number | null;
  started_at: string | null;
  end_at: string | null;
  remaining_ms: number | null;
  cycle_count: number;
  break_pending: boolean;
  next_break_type: 'short' | 'long' | null;
  next_break_minutes: number | null;
  long_break_every: number;
}

export interface FocusSessionView {
  id: string;
  source_type: 'task' | 'habit' | 'free';
  source_id: string | null;
  source_title: string;
  started_at: string;
  ended_at: string;
  planned_seconds: number;
  actual_seconds: number;
  status: 'completed' | 'aborted';
  local_date: string | null;
}

export interface FocusHistory {
  total_rounds: number;
  total_seconds: number;
  total_minutes: number;
  sessions: FocusSessionView[];
}

export interface AlertPayload {
  id: number;
  sound_enabled: boolean;
  sound_name: SoundName;
  theme: ThemeSetting;
  kind: 'focus-completed' | 'break-completed';
  title: string;
  subtitle: string;
  note?: string;
  break_type?: 'short' | 'long';
  break_minutes?: number;
  break_label?: string;
  can_start_break?: boolean;
  can_complete_task?: boolean;
  task_title?: string;
  rounds?: number;
}

export interface Settlement {
  session_id: string;
  source_type: 'task' | 'habit' | 'free';
  source_id: string | null;
  title: string;
  task: { id: string; title: string; status: 'todo' | 'done' } | null;
  habit_checkin: {
    state: 'success' | 'manual' | 'archived' | 'not_scheduled' | 'missing' | 'none';
    habit_id: string | null;
    name: string;
    streak: number | null;
    reason: string | null;
  } | null;
  actual_seconds: number;
  planned_seconds: number;
  local_date: string | null;
  ended_at: string;
  recovered: boolean;
  suggested_break: { type: 'short' | 'long'; minutes: number };
  can_start_break: boolean;
  can_complete_task: boolean;
}

export interface Snapshot {
  revision: number;
  now: string;
  today: string;
  app_version: string;
  data_path: string;
  quick_shortcut_available: boolean;
  settings: Settings;
  timer: TimerView;
  settlement: Settlement | null;
  tasks: {
    inbox: TaskView[];
    today_incomplete: TaskView[];
    today_completed: TaskView[];
    planned_groups: { date: string; tasks: TaskView[] }[];
    completed: TaskView[];
    counts: TaskCounts;
  };
  habits: HabitsBucket;
  focus: {
    today_sessions: FocusSessionView[];
    today_rounds: number;
    today_minutes: number;
    today_seconds: number;
  };
}

export interface HabitDetail {
  habit: HabitView;
  month: string;
  today: string;
  created_date: string;
  checkin_dates: string[];
  calendar: {
    start: string;
    end: string;
    days: number;
    first_weekday: number;
  };
  stats: {
    current_streak: number;
    longest_streak: number;
    month_checked: number;
    month_due: number;
    month_rate: number | null;
  };
}

export interface TaskInput {
  title: string;
  note: string;
  planDate: string | null;
  priority: number;
}

export interface HabitInput {
  name: string;
  icon: string;
  color: string;
  scheduleType: 'daily' | 'weekdays';
  weekdays: number[];
  focusEnabled: boolean;
  reminderTime: string | null;
}
