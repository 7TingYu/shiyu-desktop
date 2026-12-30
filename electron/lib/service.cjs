'use strict';

const crypto = require('node:crypto');
const { openDatabase, transaction, DEFAULT_SETTINGS } = require('./db.cjs');
const {
  localDateOf,
  localTimeHHmm,
  isValidDateStr,
  isValidTimeStr,
  isValidMonthStr,
  addDays,
  diffDays,
  weekdayOf,
  monthOf,
  monthRange,
} = require('./time.cjs');

const HABIT_ICONS = ['book', 'water', 'run', 'stretch', 'moon', 'sun', 'pencil', 'code', 'music', 'heart', 'leaf', 'apple'];
const HABIT_COLORS = ['#e2553c', '#3c6854', '#d99a32', '#3e7694', '#8c5e7d', '#9b6b4f'];
const SOUND_NAMES = ['bell', 'wood', 'chime'];
const THEMES = ['system', 'light', 'dark'];

function fail(message) {
  throw new Error(message);
}

function toBool(v) {
  return v === true || v === 1 || v === '1';
}

function normalizePriority(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 3) fail('优先级无效。');
  return n;
}

function normalizeTaskTitle(value) {
  if (typeof value !== 'string') fail('请输入任务标题。');
  const title = value.trim();
  if (!title) fail('请输入任务标题。');
  if (title.length > 120) fail('任务标题最多 120 个字符。');
  return title;
}

function normalizeNote(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') fail('备注格式无效。');
  if (value.length > 5000) fail('备注最多 5000 个字符。');
  return value;
}

function normalizePlanDate(value) {
  if (value === undefined || value === null || value === '') return null;
  if (!isValidDateStr(value)) fail('计划日期格式无效。');
  return value;
}

function normalizeHabitName(value) {
  if (typeof value !== 'string') fail('请输入习惯名称。');
  const name = value.trim();
  if (!name) fail('请输入习惯名称。');
  if (name.length > 30) fail('习惯名称最多 30 个字符。');
  return name;
}

function parseWeekdays(habit) {
  let arr = habit.weekdays;
  if (typeof arr === 'string') {
    try {
      arr = JSON.parse(arr);
    } catch {
      arr = [];
    }
  }
  if (!Array.isArray(arr)) return [];
  return [...new Set(arr.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 7))].sort((a, b) => a - b);
}

function isScheduledOn(habit, dateStr) {
  if (habit.schedule_type === 'daily') return true;
  return parseWeekdays(habit).includes(weekdayOf(dateStr));
}

/**
 * 连续天数口径（PRD 4.4.3）：
 * - 计划日为当前习惯计划在对应日期上应打卡的日子。
 * - 当前连续：从今天往前逐日检查；今天未打卡不提前中断；遇到第一个未打卡的非今日计划日停止。
 * - 最长连续：历史上所有连续已打卡计划日的最大长度；未打卡的今天不计入、不打断。
 */
function computeStreaks(habit, checkinSet, todayStr) {
  const createdDate = localDateOf(habit.created_at);
  const current = (() => {
    let count = 0;
    let d = todayStr;
    let guard = 0;
    while (d >= createdDate && guard < 4000) {
      if (isScheduledOn(habit, d)) {
        if (checkinSet.has(d)) {
          count += 1;
        } else if (d !== todayStr) {
          break;
        }
      }
      d = addDays(d, -1);
      guard += 1;
    }
    return count;
  })();

  const longest = (() => {
    let best = 0;
    let run = 0;
    let d = createdDate;
    let guard = 0;
    while (d <= todayStr && guard < 4000) {
      if (isScheduledOn(habit, d)) {
        if (checkinSet.has(d)) {
          run += 1;
          if (run > best) best = run;
        } else if (d !== todayStr) {
          run = 0;
        }
      }
      d = addDays(d, 1);
      guard += 1;
    }
    return best;
  })();

  return { current, longest };
}

class ShiyuService {
  constructor({ dbPath = ':memory:', now = () => new Date(), appVersion = '1.0.0', dataPath = '' } = {}) {
    this.dbPath = dbPath;
    this.db = openDatabase(dbPath);
    this.nowFn = now;
    this.appVersion = appVersion;
    this.dataPath = dataPath;
    this.revision = 0;
    this.pendingSettlement = null;
    this.quickShortcutAvailable = true;
    this.timer = this._readTimer();
    this._reconcileOnStartup();
  }

  close() {
    try {
      this.db.close();
    } catch {
      // ignore
    }
  }

  _now() {
    const value = this.nowFn();
    return value instanceof Date ? new Date(value.getTime()) : new Date(value);
  }

  _bump() {
    this.revision += 1;
  }

  _tx(fn) {
    return transaction(this.db, fn);
  }

  /* ------------------------------------------------------------------ */
  /* Settings                                                            */
  /* ------------------------------------------------------------------ */

  _settingsRow() {
    return { ...this.db.prepare('SELECT * FROM app_settings WHERE id = 1').get() };
  }

  getSettings() {
    const row = this._settingsRow();
    return {
      focus_minutes: row.focus_minutes,
      short_break_minutes: row.short_break_minutes,
      long_break_minutes: row.long_break_minutes,
      long_break_every: row.long_break_every,
      sound_enabled: !!row.sound_enabled,
      sound_name: row.sound_name,
      notifications_enabled: !!row.notifications_enabled,
      quick_capture_enabled: !!row.quick_capture_enabled,
      daily_goal_sessions: row.daily_goal_sessions,
      theme: row.theme,
      onboarded: !!row.onboarded,
      schema_version: row.schema_version,
    };
  }

  updateSettings(patch = {}) {
    if (!patch || typeof patch !== 'object') fail('设置格式无效。');
    const next = {};
    const intField = (key, min, max, label) => {
      if (patch[key] === undefined) return;
      const n = Number(patch[key]);
      if (!Number.isInteger(n) || n < min || n > max) fail(`${label}需为 ${min}–${max} 的整数。`);
      next[key] = n;
    };
    intField('focus_minutes', 1, 180, '专注时长');
    intField('short_break_minutes', 1, 60, '短休时长');
    intField('long_break_minutes', 1, 90, '长休时长');
    intField('long_break_every', 2, 8, '长休间隔');
    intField('daily_goal_sessions', 1, 12, '每日目标');

    const boolField = (key, label) => {
      if (patch[key] === undefined) return;
      if (typeof patch[key] !== 'boolean' && patch[key] !== 0 && patch[key] !== 1) fail(`${label}格式无效。`);
      next[key] = toBool(patch[key]) ? 1 : 0;
    };
    boolField('sound_enabled', '提示音开关');
    boolField('notifications_enabled', '通知开关');
    boolField('quick_capture_enabled', '快速收集开关');
    boolField('onboarded', '引导状态');

    if (patch.sound_name !== undefined) {
      if (!SOUND_NAMES.includes(patch.sound_name)) fail('提示音选项无效。');
      next.sound_name = patch.sound_name;
    }
    if (patch.theme !== undefined) {
      if (!THEMES.includes(patch.theme)) fail('主题选项无效。');
      next.theme = patch.theme;
    }

    const keys = Object.keys(next);
    if (keys.length) {
      const sql = `UPDATE app_settings SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = 1`;
      this.db.prepare(sql).run(...keys.map((k) => next[k]));
      this._bump();
    }
    return this.getSettings();
  }

  /* ------------------------------------------------------------------ */
  /* Tasks                                                               */
  /* ------------------------------------------------------------------ */

  _focusAggByTask() {
    const rows = this.db
      .prepare(
        `SELECT source_id, SUM(actual_seconds) AS total_seconds, COUNT(*) AS rounds
         FROM focus_sessions
         WHERE status = 'completed' AND source_type = 'task' AND source_id IS NOT NULL
         GROUP BY source_id`
      )
      .all();
    const map = new Map();
    for (const r of rows) map.set(r.source_id, { seconds: r.total_seconds || 0, rounds: r.rounds || 0 });
    return map;
  }

  _taskView(row, agg = null, todayStr = null) {
    const stats = agg || this._focusAggByTask().get(row.id) || { seconds: 0, rounds: 0 };
    const carryDays = todayStr && row.plan_date && row.plan_date < todayStr && row.status === 'todo' ? diffDays(row.plan_date, todayStr) : 0;
    return {
      id: row.id,
      title: row.title,
      note: row.note,
      plan_date: row.plan_date,
      priority: row.priority,
      status: row.status,
      completed_at: row.completed_at,
      created_at: row.created_at,
      updated_at: row.updated_at,
      focus_seconds: stats.seconds,
      focus_minutes: Math.floor(stats.seconds / 60),
      focus_rounds: stats.rounds,
      carry_days: carryDays,
    };
  }

  _allTaskViews(todayStr) {
    const agg = this._focusAggByTask();
    return this.db
      .prepare('SELECT * FROM tasks ORDER BY created_at ASC')
      .all()
      .map((row) => this._taskView(row, agg.get(row.id) || null, todayStr));
  }

  _requireTask(id) {
    const row = this.db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
    if (!row) fail('任务不存在或已被删除。');
    return { ...row };
  }

  createTask({ title, note = '', planDate = null, priority = 0 } = {}) {
    const cleanTitle = normalizeTaskTitle(title);
    const cleanNote = normalizeNote(note);
    const cleanPlan = normalizePlanDate(planDate);
    const cleanPriority = normalizePriority(priority);
    const nowIso = this._now().toISOString();
    const id = crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO tasks (id, title, note, plan_date, priority, status, completed_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'todo', NULL, ?, ?)`
      )
      .run(id, cleanTitle, cleanNote, cleanPlan, cleanPriority, nowIso, nowIso);
    this._bump();
    const today = localDateOf(nowIso);
    return this._taskView(this._requireTask(id), null, today);
  }

  quickAdd(title) {
    return this.createTask({ title, planDate: null, priority: 0 });
  }

  updateTask(id, patch = {}) {
    const existing = this._requireTask(id);
    if (!patch || typeof patch !== 'object') fail('任务格式无效。');
    const next = {
      title: patch.title === undefined ? existing.title : normalizeTaskTitle(patch.title),
      note: patch.note === undefined ? existing.note : normalizeNote(patch.note),
      plan_date: patch.planDate === undefined ? existing.plan_date : normalizePlanDate(patch.planDate),
      priority: patch.priority === undefined ? existing.priority : normalizePriority(patch.priority),
    };
    const nowIso = this._now().toISOString();
    this.db
      .prepare('UPDATE tasks SET title = ?, note = ?, plan_date = ?, priority = ?, updated_at = ? WHERE id = ?')
      .run(next.title, next.note, next.plan_date, next.priority, nowIso, id);
    this._bump();
    const today = localDateOf(nowIso);
    return this._taskView(this._requireTask(id), null, today);
  }

  _setTaskDoneInternal(id, done, nowIso) {
    const existing = this._requireTask(id);
    if (done) {
      if (existing.status === 'done') return;
      this.db
        .prepare(`UPDATE tasks SET status = 'done', completed_at = ?, updated_at = ? WHERE id = ?`)
        .run(nowIso, nowIso, id);
    } else {
      if (existing.status === 'todo') return;
      this.db
        .prepare(`UPDATE tasks SET status = 'todo', completed_at = NULL, updated_at = ? WHERE id = ?`)
        .run(nowIso, id);
    }
  }

  setTaskDone(id, done) {
    this._setTaskDoneInternal(id, !!done, this._now().toISOString());
    this._bump();
  }

  deleteTask(id) {
    this._requireTask(id);
    this._tx(() => {
      this.db.prepare(`UPDATE focus_sessions SET source_id = NULL WHERE source_type = 'task' AND source_id = ?`).run(id);
      this.db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
    });
    this._bump();
  }

  _taskCollections(todayStr) {
    const all = this._allTaskViews(todayStr);
    const inbox = all
      .filter((t) => t.status === 'todo' && !t.plan_date)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const todayIncomplete = all
      .filter((t) => t.status === 'todo' && t.plan_date && t.plan_date <= todayStr)
      .sort((a, b) => {
        const ao = a.carry_days > 0 ? 0 : 1;
        const bo = b.carry_days > 0 ? 0 : 1;
        if (ao !== bo) return ao - bo;
        if (ao === 0) {
          const byDate = a.plan_date.localeCompare(b.plan_date);
          if (byDate !== 0) return byDate;
        }
        return b.priority - a.priority || a.created_at.localeCompare(b.created_at);
      });
    const todayCompleted = all
      .filter((t) => t.status === 'done' && t.completed_at && localDateOf(t.completed_at) === todayStr)
      .sort((a, b) => b.completed_at.localeCompare(a.completed_at));
    const planned = all
      .filter((t) => t.status === 'todo' && t.plan_date && t.plan_date > todayStr)
      .sort((a, b) => a.plan_date.localeCompare(b.plan_date) || b.priority - a.priority || a.created_at.localeCompare(b.created_at));
    const groupMap = new Map();
    for (const t of planned) {
      if (!groupMap.has(t.plan_date)) groupMap.set(t.plan_date, []);
      groupMap.get(t.plan_date).push(t);
    }
    const plannedGroups = [...groupMap.entries()].map(([date, tasks]) => ({ date, tasks }));
    const completed = all
      .filter((t) => t.status === 'done')
      .sort((a, b) => (b.completed_at || '').localeCompare(a.completed_at || ''));
    const openCount = all.filter((t) => t.status === 'todo').length;
    return {
      all,
      inbox,
      todayIncomplete,
      todayCompleted,
      planned,
      plannedGroups,
      completed,
      counts: {
        inbox: inbox.length,
        today_incomplete: todayIncomplete.length,
        today_completed: todayCompleted.length,
        today_total: todayIncomplete.length + todayCompleted.length,
        planned: planned.length,
        open_total: openCount,
        completed_total: completed.length,
      },
    };
  }

  /* ------------------------------------------------------------------ */
  /* Habits                                                              */
  /* ------------------------------------------------------------------ */

  _requireHabit(id) {
    const row = this.db.prepare('SELECT * FROM habits WHERE id = ?').get(id);
    if (!row) fail('习惯不存在或已被删除。');
    return { ...row };
  }

  _checkinDatesForHabit(habitId) {
    return new Set(
      this.db
        .prepare('SELECT local_date FROM habit_checkins WHERE habit_id = ? ORDER BY local_date ASC')
        .all(habitId)
        .map((r) => r.local_date)
    );
  }

  _habitView(row, checkinSet, todayCheckin, todayStr) {
    const streaks = computeStreaks(row, checkinSet, todayStr);
    return {
      id: row.id,
      name: row.name,
      icon: row.icon,
      color: row.color,
      schedule_type: row.schedule_type,
      weekdays: parseWeekdays(row),
      focus_enabled: !!row.focus_enabled,
      reminder_time: row.reminder_time,
      last_reminded_date: row.last_reminded_date,
      archived_at: row.archived_at,
      created_at: row.created_at,
      updated_at: row.updated_at,
      scheduled_today: isScheduledOn(row, todayStr),
      checked_today: !!todayCheckin,
      checkin_source: todayCheckin ? todayCheckin.source : null,
      current_streak: streaks.current,
      longest_streak: streaks.longest,
    };
  }

  _allHabitViews(todayStr) {
    const rows = this.db.prepare('SELECT * FROM habits ORDER BY created_at ASC').all();
    const todayCheckins = new Map(
      this.db
        .prepare('SELECT * FROM habit_checkins WHERE local_date = ?')
        .all(todayStr)
        .map((r) => [r.habit_id, { ...r }])
    );
    return rows.map((row) => {
      const set = this._checkinDatesForHabit(row.id);
      return this._habitView({ ...row }, set, todayCheckins.get(row.id) || null, todayStr);
    });
  }

  _habitsSnapshot(todayStr) {
    const all = this._allHabitViews(todayStr);
    const active = all.filter((h) => !h.archived_at);
    const today = active
      .filter((h) => h.scheduled_today)
      .sort((a, b) => Number(a.checked_today) - Number(b.checked_today) || a.created_at.localeCompare(b.created_at));
    const rest = active.filter((h) => !h.scheduled_today).sort((a, b) => a.created_at.localeCompare(b.created_at));
    const archived = all
      .filter((h) => !!h.archived_at)
      .sort((a, b) => String(b.archived_at).localeCompare(String(a.archived_at)));
    return {
      today,
      rest,
      archived,
      today_total: today.length,
      today_done: today.filter((h) => h.checked_today).length,
    };
  }

  _normalizeHabitInput(input, existing = null) {
    if (!input || typeof input !== 'object') fail('习惯格式无效。');
    const base = existing || {};
    const name = normalizeHabitName(input.name === undefined ? base.name : input.name);
    const icon = input.icon === undefined ? base.icon || 'leaf' : input.icon;
    if (!HABIT_ICONS.includes(icon)) fail('习惯图标无效。');
    const color = input.color === undefined ? base.color || HABIT_COLORS[0] : String(input.color).toLowerCase();
    if (!HABIT_COLORS.includes(color)) fail('习惯颜色无效。');
    const scheduleType = input.scheduleType === undefined ? base.schedule_type || 'daily' : input.scheduleType;
    if (!['daily', 'weekdays'].includes(scheduleType)) fail('打卡计划无效。');
    let weekdays = input.weekdays === undefined ? parseWeekdays(base) : input.weekdays;
    if (!Array.isArray(weekdays)) fail('每周打卡日格式无效。');
    weekdays = [...new Set(weekdays.map(Number))].sort((a, b) => a - b);
    if (weekdays.some((n) => !Number.isInteger(n) || n < 1 || n > 7)) fail('每周打卡日需为周一至周日。');
    if (scheduleType === 'weekdays' && weekdays.length === 0) fail('请至少选择一个打卡日。');
    if (scheduleType === 'daily') weekdays = [];
    const focusEnabled = input.focusEnabled === undefined ? !!base.focus_enabled : toBool(input.focusEnabled);
    let reminderTime = input.reminderTime === undefined ? base.reminder_time ?? null : input.reminderTime;
    if (reminderTime === '' || reminderTime === null || reminderTime === undefined) reminderTime = null;
    else if (!isValidTimeStr(reminderTime)) fail('提醒时间格式无效。');
    return { name, icon, color, scheduleType, weekdays, focusEnabled, reminderTime };
  }

  createHabit(input = {}) {
    const v = this._normalizeHabitInput(input);
    const id = crypto.randomUUID();
    const nowIso = this._now().toISOString();
    this.db
      .prepare(
        `INSERT INTO habits
          (id, name, icon, color, schedule_type, weekdays, focus_enabled, reminder_time, last_reminded_date, archived_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`
      )
      .run(id, v.name, v.icon, v.color, v.scheduleType, JSON.stringify(v.weekdays), v.focusEnabled ? 1 : 0, v.reminderTime, nowIso, nowIso);
    this._bump();
    return this._habitByIdView(id, localDateOf(nowIso));
  }

  _habitByIdView(id, todayStr) {
    return this._allHabitViews(todayStr).find((h) => h.id === id) || null;
  }

  updateHabit(id, input = {}) {
    const existing = this._requireHabit(id);
    const v = this._normalizeHabitInput(input, existing);
    const nowIso = this._now().toISOString();
    this.db
      .prepare(
        `UPDATE habits
         SET name = ?, icon = ?, color = ?, schedule_type = ?, weekdays = ?, focus_enabled = ?, reminder_time = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(v.name, v.icon, v.color, v.scheduleType, JSON.stringify(v.weekdays), v.focusEnabled ? 1 : 0, v.reminderTime, nowIso, id);
    this._bump();
    return this._habitByIdView(id, localDateOf(nowIso));
  }

  archiveHabit(id) {
    this._requireHabit(id);
    const nowIso = this._now().toISOString();
    this.db.prepare('UPDATE habits SET archived_at = COALESCE(archived_at, ?), updated_at = ? WHERE id = ?').run(nowIso, nowIso, id);
    this._bump();
  }

  unarchiveHabit(id) {
    this._requireHabit(id);
    const nowIso = this._now().toISOString();
    this.db.prepare('UPDATE habits SET archived_at = NULL, updated_at = ? WHERE id = ?').run(nowIso, id);
    this._bump();
  }

  deleteHabit(id) {
    this._requireHabit(id);
    this._tx(() => {
      this.db.prepare(`UPDATE focus_sessions SET source_id = NULL WHERE source_type = 'habit' AND source_id = ?`).run(id);
      this.db.prepare('DELETE FROM habits WHERE id = ?').run(id);
    });
    this._bump();
  }

  checkInHabit(id) {
    const habit = this._requireHabit(id);
    if (habit.archived_at) fail('已归档的习惯不能打卡。');
    const now = this._now();
    const today = localDateOf(now);
    if (!isScheduledOn(habit, today)) fail('今天无需为这个习惯打卡。');
    const existing = this.db.prepare('SELECT 1 FROM habit_checkins WHERE habit_id = ? AND local_date = ?').get(id, today);
    if (!existing) {
      this.db
        .prepare(
          `INSERT INTO habit_checkins (id, habit_id, local_date, checked_at, source, focus_session_id)
           VALUES (?, ?, ?, ?, 'manual', NULL)`
        )
        .run(crypto.randomUUID(), id, today, now.toISOString());
      this._bump();
    }
    return this._habitByIdView(id, today);
  }

  uncheckHabit(id) {
    this._requireHabit(id);
    const now = this._now();
    const today = localDateOf(now);
    const result = this.db.prepare('DELETE FROM habit_checkins WHERE habit_id = ? AND local_date = ?').run(id, today);
    if (result.changes > 0) this._bump();
    return this._habitByIdView(id, today);
  }

  getHabitDetail(id, monthStr = null) {
    const habitRow = this._requireHabit(id);
    const now = this._now();
    const today = localDateOf(now);
    const month = monthStr || monthOf(today);
    if (!isValidMonthStr(month)) fail('月份格式无效。');
    const range = monthRange(month);
    const checkinSet = this._checkinDatesForHabit(id);
    const checkinDates = [...checkinSet].filter((d) => d >= range.start && d <= range.end).sort();
    const view = this._habitView(habitRow, checkinSet, checkinSet.has(today) ? { source: this._todayCheckinSource(id, today) } : null, today);
    const createdDate = localDateOf(habitRow.created_at);
    const statsStart = range.start > createdDate ? range.start : createdDate;
    const statsEnd = range.end < today ? range.end : today;
    let due = 0;
    let checked = 0;
    if (statsStart <= statsEnd) {
      let d = statsStart;
      let guard = 0;
      while (d <= statsEnd && guard < 400) {
        if (isScheduledOn(habitRow, d)) {
          due += 1;
          if (checkinSet.has(d)) checked += 1;
        }
        d = addDays(d, 1);
        guard += 1;
      }
    }
    return {
      habit: view,
      month,
      today,
      created_date: createdDate,
      checkin_dates: checkinDates,
      calendar: {
        start: range.start,
        end: range.end,
        days: range.days,
        first_weekday: weekdayOf(range.start),
      },
      stats: {
        current_streak: view.current_streak,
        longest_streak: view.longest_streak,
        month_checked: checked,
        month_due: due,
        month_rate: due > 0 ? checked / due : null,
      },
    };
  }

  _todayCheckinSource(habitId, todayStr) {
    const row = this.db.prepare('SELECT source FROM habit_checkins WHERE habit_id = ? AND local_date = ?').get(habitId, todayStr);
    return row ? row.source : null;
  }

  /* ------------------------------------------------------------------ */
  /* Focus timer                                                         */
  /* ------------------------------------------------------------------ */

  _readTimer() {
    return { ...this.db.prepare('SELECT * FROM timer_state WHERE id = 1').get() };
  }

  _idleState(cycleCount, breakPending, nowIso) {
    return {
      phase: 'idle',
      run_state: 'idle',
      session_id: null,
      source_type: null,
      source_id: null,
      source_title_snapshot: null,
      planned_seconds: null,
      started_at: null,
      end_at: null,
      remaining_ms: null,
      cycle_count: cycleCount,
      break_pending: breakPending ? 1 : 0,
      updated_at: nowIso,
    };
  }

  _persistTimer(full) {
    this.db
      .prepare(
        `UPDATE timer_state SET
           phase = ?, run_state = ?, session_id = ?, source_type = ?, source_id = ?,
           source_title_snapshot = ?, planned_seconds = ?, started_at = ?, end_at = ?,
           remaining_ms = ?, cycle_count = ?, break_pending = ?, updated_at = ?
         WHERE id = 1`
      )
      .run(
        full.phase,
        full.run_state,
        full.session_id ?? null,
        full.source_type ?? null,
        full.source_id ?? null,
        full.source_title_snapshot ?? null,
        full.planned_seconds ?? null,
        full.started_at ?? null,
        full.end_at ?? null,
        full.remaining_ms ?? null,
        full.cycle_count ?? 0,
        full.break_pending ? 1 : 0,
        full.updated_at || this._now().toISOString()
      );
  }

  _applyTimer(next) {
    this.timer = { ...this.timer, ...next };
    this._persistTimer(this.timer);
  }

  getTimer() {
    return this._timerView();
  }

  _timerView() {
    const t = this.timer;
    const settings = this.getSettings();
    const shouldLong = t.cycle_count >= settings.long_break_every;
    let nextBreakType = null;
    let nextBreakMinutes = null;
    if (t.phase === 'idle' && t.break_pending) {
      nextBreakType = shouldLong ? 'long' : 'short';
      nextBreakMinutes = shouldLong ? settings.long_break_minutes : settings.short_break_minutes;
    }
    return {
      phase: t.phase,
      run_state: t.run_state,
      session_id: t.session_id,
      source_type: t.source_type,
      source_id: t.source_id,
      source_title: t.source_title_snapshot || '',
      planned_seconds: t.planned_seconds,
      started_at: t.started_at,
      end_at: t.end_at,
      remaining_ms: t.remaining_ms,
      cycle_count: t.cycle_count,
      break_pending: !!t.break_pending,
      next_break_type: nextBreakType,
      next_break_minutes: nextBreakMinutes,
      long_break_every: settings.long_break_every,
    };
  }

  startFocus({ sourceType = 'free', sourceId = null } = {}) {
    if (this.timer.phase !== 'idle') fail('当前已有进行中的计时，请先完成或放弃。');
    const now = this._now();
    const nowIso = now.toISOString();
    const today = localDateOf(now);
    const settings = this.getSettings();
    let type = sourceType || 'free';
    let sid = null;
    let title = '自由专注';

    if (type === 'task') {
      const task = sourceId ? this.db.prepare('SELECT * FROM tasks WHERE id = ?').get(sourceId) : null;
      if (!task) fail('任务不存在或已被删除。');
      sid = task.id;
      title = task.title;
    } else if (type === 'habit') {
      const habit = sourceId ? this.db.prepare('SELECT * FROM habits WHERE id = ?').get(sourceId) : null;
      if (!habit) fail('习惯不存在或已被删除。');
      if (habit.archived_at) fail('该习惯已归档，无法开始专注打卡。');
      if (!habit.focus_enabled) fail('该习惯未开启「专注打卡」。');
      if (!isScheduledOn(habit, today)) fail('该习惯今天无需打卡。');
      const checked = this.db.prepare('SELECT 1 FROM habit_checkins WHERE habit_id = ? AND local_date = ?').get(habit.id, today);
      if (checked) fail('该习惯今天已完成打卡，无需再专注打卡。');
      sid = habit.id;
      title = habit.name;
    } else {
      type = 'free';
    }

    let cycle = this.timer.cycle_count;
    if (cycle >= settings.long_break_every) cycle = 0;
    const plannedSeconds = settings.focus_minutes * 60;
    const endAt = new Date(now.getTime() + plannedSeconds * 1000);
    this.pendingSettlement = null;
    this._applyTimer({
      phase: 'focus',
      run_state: 'running',
      session_id: crypto.randomUUID(),
      source_type: type,
      source_id: sid,
      source_title_snapshot: title,
      planned_seconds: plannedSeconds,
      started_at: nowIso,
      end_at: endAt.toISOString(),
      remaining_ms: null,
      cycle_count: cycle,
      break_pending: 0,
      updated_at: nowIso,
    });
    this._bump();
  }

  pauseTimer() {
    const t = this.timer;
    if (t.phase === 'idle' || t.run_state !== 'running' || !t.end_at) fail('当前没有运行中的计时。');
    const now = this._now();
    const remaining = Date.parse(t.end_at) - now.getTime();
    if (remaining <= 0) {
      this.tick(now);
      return;
    }
    this._applyTimer({
      run_state: 'paused',
      remaining_ms: Math.max(0, remaining),
      end_at: null,
      updated_at: now.toISOString(),
    });
    this._bump();
  }

  resumeTimer() {
    const t = this.timer;
    if (t.phase === 'idle' || t.run_state !== 'paused') fail('当前没有暂停中的计时。');
    const now = this._now();
    const remaining = Math.max(0, t.remaining_ms || 0);
    if (remaining <= 0) {
      if (t.phase === 'focus') this._finishFocus(now, now, false);
      else this._finishBreak(now);
      return;
    }
    this._applyTimer({
      run_state: 'running',
      end_at: new Date(now.getTime() + remaining).toISOString(),
      remaining_ms: null,
      updated_at: now.toISOString(),
    });
    this._bump();
  }

  abandonFocus() {
    const t = this.timer;
    if (t.phase !== 'focus') fail('当前没有进行中的专注。');
    const now = this._now();
    const nowIso = now.toISOString();
    const remaining =
      t.run_state === 'running' && t.end_at ? Math.max(0, Date.parse(t.end_at) - now.getTime()) : Math.max(0, t.remaining_ms || 0);
    const planned = t.planned_seconds || 0;
    const elapsed = Math.max(0, Math.min(planned, Math.floor((planned * 1000 - remaining) / 1000)));
    let sourceId = t.source_id || null;
    if (t.source_type === 'task' && sourceId) {
      const row = this.db.prepare('SELECT id FROM tasks WHERE id = ?').get(sourceId);
      if (!row) sourceId = null;
    } else if (t.source_type === 'habit' && sourceId) {
      const row = this.db.prepare('SELECT id FROM habits WHERE id = ?').get(sourceId);
      if (!row) sourceId = null;
    }
    const idle = this._idleState(t.cycle_count, 0, nowIso);
    this._tx(() => {
      this.db
        .prepare(
          `INSERT INTO focus_sessions
            (id, source_type, source_id, source_title_snapshot, started_at, ended_at, planned_seconds, actual_seconds, status, local_date, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'aborted', NULL, ?)`
        )
        .run(
          t.session_id || crypto.randomUUID(),
          t.source_type || 'free',
          sourceId,
          t.source_title_snapshot || '自由专注',
          t.started_at || nowIso,
          nowIso,
          planned,
          elapsed,
          nowIso
        );
      this._persistTimer({ ...t, ...idle });
    });
    this.timer = { ...t, ...idle };
    this._bump();
  }

  startBreak(type = null) {
    const t = this.timer;
    if (t.phase !== 'idle') fail('当前有进行中的计时，无法开始休息。');
    if (!t.break_pending) fail('当前没有待开始的休息。');
    const settings = this.getSettings();
    const shouldLong = t.cycle_count >= settings.long_break_every;
    if (type === 'long' && !shouldLong) fail('还未完成一轮循环，先进行短休。');
    if (type === 'short' && shouldLong) fail('已完成本轮循环，请开始长休。');
    const phase = shouldLong ? 'long_break' : 'short_break';
    const minutes = shouldLong ? settings.long_break_minutes : settings.short_break_minutes;
    const plannedSeconds = minutes * 60;
    const now = this._now();
    const nowIso = now.toISOString();
    this.pendingSettlement = null;
    this._applyTimer({
      phase,
      run_state: 'running',
      session_id: null,
      source_type: null,
      source_id: null,
      source_title_snapshot: null,
      planned_seconds: plannedSeconds,
      started_at: nowIso,
      end_at: new Date(now.getTime() + plannedSeconds * 1000).toISOString(),
      remaining_ms: null,
      cycle_count: t.cycle_count,
      break_pending: 0,
      updated_at: nowIso,
    });
    this._bump();
  }

  skipBreak() {
    const t = this.timer;
    if (t.phase !== 'short_break' && t.phase !== 'long_break') fail('当前没有进行中的休息。');
    const now = this._now();
    const cycle = t.phase === 'long_break' ? 0 : t.cycle_count;
    this._applyTimer(this._idleState(cycle, 0, now.toISOString()));
    this._bump();
  }

  _autoCheckinForFocus(habitId, sessionId, localDate, checkedAtIso) {
    const habit = this.db.prepare('SELECT * FROM habits WHERE id = ?').get(habitId);
    if (!habit) return;
    if (habit.archived_at) return;
    if (!isScheduledOn(habit, localDate)) return;
    const existing = this.db.prepare('SELECT 1 FROM habit_checkins WHERE habit_id = ? AND local_date = ?').get(habitId, localDate);
    if (existing) return;
    this.db
      .prepare(
        `INSERT INTO habit_checkins (id, habit_id, local_date, checked_at, source, focus_session_id)
         VALUES (?, ?, ?, ?, 'focus', ?)`
      )
      .run(crypto.randomUUID(), habitId, localDate, checkedAtIso, sessionId);
  }

  _finishFocus(endAtDate, now, recovered) {
    const s = { ...this.timer };
    if (s.phase !== 'focus') return null;
    const endMs = endAtDate.getTime();
    const endedIso = endAtDate.toISOString();
    const nowIso = now.toISOString();
    const localDate = localDateOf(endAtDate);
    const plannedSeconds = s.planned_seconds || 0;
    const sessionId = s.session_id || crypto.randomUUID();
    const idle = this._idleState(s.cycle_count + 1, recovered ? 0 : 1, nowIso);
    let newCycle = s.cycle_count + 1;

    const result = this._tx(() => {
      const existing = this.db.prepare('SELECT * FROM focus_sessions WHERE id = ?').get(sessionId);
      if (!existing) {
        let sourceId = s.source_id || null;
        if (s.source_type === 'task' && sourceId) {
          const row = this.db.prepare('SELECT id FROM tasks WHERE id = ?').get(sourceId);
          if (!row) sourceId = null;
        } else if (s.source_type === 'habit' && sourceId) {
          const row = this.db.prepare('SELECT id FROM habits WHERE id = ?').get(sourceId);
          if (!row) sourceId = null;
        }
        this.db
          .prepare(
            `INSERT INTO focus_sessions
              (id, source_type, source_id, source_title_snapshot, started_at, ended_at, planned_seconds, actual_seconds, status, local_date, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?)`
          )
          .run(
            sessionId,
            s.source_type || 'free',
            sourceId,
            s.source_title_snapshot || '自由专注',
            s.started_at || endedIso,
            endedIso,
            plannedSeconds,
            plannedSeconds,
            localDate,
            nowIso
          );
        if (s.source_type === 'habit' && sourceId) {
          this._autoCheckinForFocus(sourceId, sessionId, localDate, endedIso);
        }
      } else {
        newCycle = s.cycle_count;
      }
      const idleRow = this._idleState(newCycle, recovered ? 0 : 1, nowIso);
      this._persistTimer({ ...s, ...idleRow });
      return { sessionId, localDate, newCycle };
    });

    this.timer = { ...s, ...this._idleState(result.newCycle, recovered ? 0 : 1, nowIso) };
    this.pendingSettlement = { sessionId: result.sessionId, recovered: !!recovered };
    this._bump();
    return result;
  }

  _finishBreak(now) {
    const t = { ...this.timer };
    const oldPhase = t.phase;
    const nowIso = now.toISOString();
    const cycle = oldPhase === 'long_break' ? 0 : t.cycle_count;
    const idle = this._idleState(cycle, 0, nowIso);
    this._applyTimer(idle);
    this._bump();
    return { phase: oldPhase, cycle_count: cycle };
  }

  tick(nowArg = null) {
    const now = nowArg instanceof Date ? new Date(nowArg.getTime()) : this._now();
    const t = this.timer;
    if (t.phase === 'idle' || t.run_state !== 'running' || !t.end_at) return { changed: false, events: [] };
    const endMs = Date.parse(t.end_at);
    if (!Number.isFinite(endMs) || now.getTime() < endMs) return { changed: false, events: [] };
    if (t.phase === 'focus') {
      const result = this._finishFocus(new Date(endMs), now, false);
      return { changed: true, events: [{ kind: 'focus-completed', ...result }] };
    }
    const result = this._finishBreak(now);
    return { changed: true, events: [{ kind: 'break-completed', ...result }] };
  }

  _reconcileOnStartup() {
    const now = this._now();
    const t = this.timer;
    if (t.phase === 'idle') return;
    if (t.phase === 'focus') {
      if (t.run_state === 'running' && t.end_at) {
        const endMs = Date.parse(t.end_at);
        if (Number.isFinite(endMs) && now.getTime() >= endMs) {
          this._finishFocus(new Date(endMs), now, true);
        }
      }
      return;
    }
    // 休息阶段异常退出直接丢弃，不补偿休息
    this._applyTimer(this._idleState(t.cycle_count, 0, now.toISOString()));
  }

  /* ------------------------------------------------------------------ */
  /* Settlement                                                          */
  /* ------------------------------------------------------------------ */

  _buildSettlement(now) {
    if (!this.pendingSettlement) return null;
    const { sessionId, recovered } = this.pendingSettlement;
    const row = this.db.prepare('SELECT * FROM focus_sessions WHERE id = ?').get(sessionId);
    if (!row) return null;
    const s = { ...row };
    const settings = this.getSettings();
    const cycle = this.timer.cycle_count;
    const suggestedType = cycle >= settings.long_break_every ? 'long' : 'short';
    const suggestedMinutes = suggestedType === 'long' ? settings.long_break_minutes : settings.short_break_minutes;
    let task = null;
    if (s.source_type === 'task' && s.source_id) {
      const t = this.db.prepare('SELECT id, title, status FROM tasks WHERE id = ?').get(s.source_id);
      if (t) task = { id: t.id, title: t.title, status: t.status };
    }
    let habitCheckin = null;
    if (s.source_type === 'habit') {
      const habit = s.source_id ? this.db.prepare('SELECT * FROM habits WHERE id = ?').get(s.source_id) : null;
      const name = habit ? habit.name : s.source_title_snapshot || '习惯';
      const today = localDateOf(now);
      let state = 'none';
      let streak = null;
      let reason = null;
      if (!habit) {
        state = 'missing';
        reason = '习惯已删除，本次仅记录专注时长。';
      } else {
        const checkin = this.db.prepare('SELECT * FROM habit_checkins WHERE habit_id = ? AND local_date = ?').get(habit.id, s.local_date);
        const set = this._checkinDatesForHabit(habit.id);
        if (checkin && checkin.focus_session_id === s.id) {
          state = 'success';
          streak = computeStreaks(habit, set, today).current;
        } else if (checkin && checkin.source === 'manual') {
          state = 'manual';
          streak = computeStreaks(habit, set, today).current;
        } else if (habit.archived_at) {
          state = 'archived';
          reason = '习惯已归档，本次未打卡。';
        } else if (!isScheduledOn(habit, s.local_date)) {
          state = 'not_scheduled';
          reason = '该习惯当日无需打卡，本次仅记录专注时长。';
        } else {
          reason = '本次未生成打卡，可在打卡页手动打卡。';
        }
      }
      habitCheckin = { state, habit_id: habit ? habit.id : null, name, streak, reason };
    }
    return {
      session_id: s.id,
      source_type: s.source_type,
      source_id: s.source_id,
      title: s.source_title_snapshot || '自由专注',
      task,
      habit_checkin: habitCheckin,
      actual_seconds: s.actual_seconds,
      planned_seconds: s.planned_seconds,
      local_date: s.local_date,
      ended_at: s.ended_at,
      recovered: !!recovered,
      suggested_break: { type: suggestedType, minutes: suggestedMinutes },
      can_start_break: !!this.timer.break_pending && this.timer.phase === 'idle',
      can_complete_task: !recovered && !!task && task.status === 'todo',
    };
  }

  dismissSettlement() {
    if (this.pendingSettlement) {
      this.pendingSettlement = null;
      this._bump();
    }
  }

  completeTaskFromSettlement() {
    if (!this.pendingSettlement) return;
    const row = this.db.prepare('SELECT * FROM focus_sessions WHERE id = ?').get(this.pendingSettlement.sessionId);
    if (row && row.source_type === 'task' && row.source_id) {
      const task = this.db.prepare('SELECT id FROM tasks WHERE id = ?').get(row.source_id);
      if (task) this._setTaskDoneInternal(row.source_id, true, this._now().toISOString());
    }
    this.pendingSettlement = null;
    this._bump();
  }

  /* ------------------------------------------------------------------ */
  /* Reminders & snapshot                                                */
  /* ------------------------------------------------------------------ */

  collectReminders(nowArg = null, options = {}) {
    const now = nowArg instanceof Date ? new Date(nowArg.getTime()) : this._now();
    const settings = this.getSettings();
    if (!settings.notifications_enabled) return [];
    const today = localDateOf(now);
    const hhmm = localTimeHHmm(now);
    const minTime = options && options.minTime ? options.minTime : null;
    const rows = this.db
      .prepare('SELECT * FROM habits WHERE archived_at IS NULL AND reminder_time IS NOT NULL ORDER BY created_at ASC')
      .all();
    const reminders = [];
    for (const raw of rows) {
      const habit = { ...raw };
      if (!isScheduledOn(habit, today)) continue;
      if (hhmm < habit.reminder_time) continue;
      if (minTime && habit.reminder_time < minTime) continue;
      if (habit.last_reminded_date === today) continue;
      const checked = this.db.prepare('SELECT 1 FROM habit_checkins WHERE habit_id = ? AND local_date = ?').get(habit.id, today);
      if (checked) continue;
      this.db.prepare('UPDATE habits SET last_reminded_date = ? WHERE id = ?').run(today, habit.id);
      const streak = computeStreaks(habit, this._checkinDatesForHabit(habit.id), today).current;
      reminders.push({ habit_id: habit.id, name: habit.name, streak });
    }
    return reminders;
  }

  getSnapshot() {
    const now = this._now();
    const today = localDateOf(now);
    const settings = this.getSettings();
    const tasksCol = this._taskCollections(today);
    const habitsSnap = this._habitsSnapshot(today);

    const focusStatsRow = this.db
      .prepare(`SELECT COUNT(*) AS rounds, COALESCE(SUM(actual_seconds), 0) AS seconds FROM focus_sessions WHERE status = 'completed' AND local_date = ?`)
      .get(today);
    const [y, m, d] = today.split('-').map(Number);
    const dayStart = new Date(y, m - 1, d, 0, 0, 0, 0).toISOString();
    const dayEnd = new Date(y, m - 1, d + 1, 0, 0, 0, 0).toISOString();
    const sessions = this.db
      .prepare('SELECT * FROM focus_sessions WHERE ended_at >= ? AND ended_at < ? ORDER BY ended_at DESC')
      .all(dayStart, dayEnd)
      .map((r) => ({
        id: r.id,
        source_type: r.source_type,
        source_id: r.source_id,
        source_title: r.source_title_snapshot || '自由专注',
        started_at: r.started_at,
        ended_at: r.ended_at,
        planned_seconds: r.planned_seconds,
        actual_seconds: r.actual_seconds,
        status: r.status,
        local_date: r.local_date,
      }));

    let settlement = null;
    if (this.pendingSettlement) {
      settlement = this._buildSettlement(now);
      if (!settlement) this.pendingSettlement = null;
    }

    return {
      revision: this.revision,
      now: now.toISOString(),
      today,
      app_version: this.appVersion,
      data_path: this.dataPath,
      quick_shortcut_available: this.quickShortcutAvailable !== false,
      settings,
      timer: this._timerView(),
      settlement,
      tasks: {
        inbox: tasksCol.inbox,
        today_incomplete: tasksCol.todayIncomplete,
        today_completed: tasksCol.todayCompleted,
        planned_groups: tasksCol.plannedGroups,
        completed: tasksCol.completed,
        counts: tasksCol.counts,
      },
      habits: habitsSnap,
      focus: {
        today_sessions: sessions,
        today_rounds: focusStatsRow.rounds || 0,
        today_minutes: Math.floor((focusStatsRow.seconds || 0) / 60),
        today_seconds: focusStatsRow.seconds || 0,
      },
    };
  }

  _focusSessionView(r) {
    return {
      id: r.id,
      source_type: r.source_type,
      source_id: r.source_id,
      source_title: r.source_title_snapshot || '自由专注',
      started_at: r.started_at,
      ended_at: r.ended_at,
      planned_seconds: r.planned_seconds,
      actual_seconds: r.actual_seconds,
      status: r.status,
      local_date: r.local_date,
    };
  }

  getFocusHistory(limit = 100) {
    const parsed = Number.parseInt(limit, 10);
    const max = Math.max(1, Math.min(500, Number.isFinite(parsed) ? parsed : 100));
    const sessions = this.db
      .prepare('SELECT * FROM focus_sessions ORDER BY ended_at DESC LIMIT ?')
      .all(max)
      .map((r) => this._focusSessionView(r));
    const totals = this.db
      .prepare("SELECT COUNT(*) AS rounds, COALESCE(SUM(actual_seconds), 0) AS seconds FROM focus_sessions WHERE status = 'completed'")
      .get();
    return {
      total_rounds: totals.rounds || 0,
      total_seconds: totals.seconds || 0,
      total_minutes: Math.floor((totals.seconds || 0) / 60),
      sessions,
    };
  }

  buildExport() {
    const tasks = this.db.prepare('SELECT * FROM tasks ORDER BY created_at ASC').all().map((r) => ({ ...r }));
    const habits = this.db
      .prepare('SELECT * FROM habits ORDER BY created_at ASC')
      .all()
      .map((h) => ({ ...h, weekdays: parseWeekdays(h), focus_enabled: !!h.focus_enabled }));
    const checkins = this.db.prepare('SELECT * FROM habit_checkins ORDER BY local_date ASC').all().map((r) => ({ ...r }));
    const focusSessions = this.db.prepare('SELECT * FROM focus_sessions ORDER BY started_at ASC').all().map((r) => ({ ...r }));
    return {
      schemaVersion: 1,
      exportedAt: this._now().toISOString(),
      app: '时屿',
      tasks,
      habits,
      checkins,
      focusSessions,
      settings: this.getSettings(),
    };
  }

  resetAll() {
    const nowIso = this._now().toISOString();
    const s = DEFAULT_SETTINGS;
    this._tx(() => {
      this.db.exec('DELETE FROM habit_checkins; DELETE FROM focus_sessions; DELETE FROM habits; DELETE FROM tasks;');
      this.db
        .prepare(
          `UPDATE app_settings SET focus_minutes=?, short_break_minutes=?, long_break_minutes=?, long_break_every=?,
             sound_enabled=?, sound_name=?, notifications_enabled=?, quick_capture_enabled=?,
             daily_goal_sessions=?, theme=?, onboarded=0 WHERE id=1`
        )
        .run(
          s.focus_minutes,
          s.short_break_minutes,
          s.long_break_minutes,
          s.long_break_every,
          s.sound_enabled,
          s.sound_name,
          s.notifications_enabled,
          s.quick_capture_enabled,
          s.daily_goal_sessions,
          s.theme
        );
      this._persistTimer(this._idleState(0, 0, nowIso));
    });
    this.timer = this._idleState(0, 0, nowIso);
    this.pendingSettlement = null;
    this._bump();
    return this.getSnapshot();
  }
}

module.exports = {
  ShiyuService,
  computeStreaks,
  isScheduledOn,
  parseWeekdays,
  HABIT_ICONS,
  HABIT_COLORS,
  SOUND_NAMES,
  THEMES,
};
