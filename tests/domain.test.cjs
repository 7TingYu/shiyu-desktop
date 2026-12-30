'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  ShiyuService,
  computeStreaks,
  isScheduledOn,
  parseWeekdays,
  HABIT_ICONS,
  HABIT_COLORS,
  SOUND_NAMES,
  THEMES,
} = require('../electron/lib/service.cjs');
const { DEFAULT_SETTINGS } = require('../electron/lib/db.cjs');

function at(y, m, d, h = 10, mi = 0, s = 0) {
  return new Date(y, m - 1, d, h, mi, s, 0);
}

function makeService(initial) {
  let current = new Date(initial.getTime());
  const svc = new ShiyuService({
    dbPath: ':memory:',
    now: () => new Date(current.getTime()),
    appVersion: '1.0.0',
    dataPath: 'C:\\test\\shiyu',
  });
  return {
    svc,
    now: () => new Date(current.getTime()),
    advance(ms) {
      current = new Date(current.getTime() + ms);
    },
    setNow(date) {
      current = new Date(date.getTime());
    },
  };
}

function habitInput(over = {}) {
  return {
    name: '阅读',
    icon: 'book',
    color: '#3c6854',
    scheduleType: 'daily',
    weekdays: [],
    focusEnabled: false,
    reminderTime: null,
    ...over,
  };
}

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

test('导出常量符合约定', () => {
  assert.equal(HABIT_ICONS.length, 12);
  assert.equal(HABIT_COLORS.length, 6);
  assert.deepEqual(SOUND_NAMES, ['bell', 'wood', 'chime']);
  assert.deepEqual(THEMES, ['system', 'light', 'dark']);
  assert.equal(parseWeekdays({ weekdays: '[5,1,3,3,9,0,"x"]' }).join(','), '1,3,5');
  assert.deepEqual(parseWeekdays({ weekdays: 'not json' }), []);
  assert.deepEqual(parseWeekdays({ weekdays: [7, 2] }), [2, 7]);
  assert.equal(isScheduledOn({ schedule_type: 'daily', weekdays: '[]' }, '2026-12-29'), true);
  assert.equal(isScheduledOn({ schedule_type: 'weekdays', weekdays: '[2,4]' }, '2026-12-29'), true);
  assert.equal(isScheduledOn({ schedule_type: 'weekdays', weekdays: '[2,4]' }, '2026-12-30'), false);
});

/* ------------------------------------------------------------------ */
/* Tasks                                                               */
/* ------------------------------------------------------------------ */

test('任务：创建校验、收集箱、今日顺延、计划分组与完成', () => {
  const life = makeService(at(2026, 12, 29, 10, 0));
  const { svc } = life;

  assert.throws(() => svc.createTask({ title: '   ' }), /请输入任务标题/);
  assert.throws(() => svc.createTask({ title: 'x', priority: 9 }), /优先级/);
  assert.throws(() => svc.createTask({ title: 'x', planDate: '2026-13-01' }), /计划日期/);

  const carried = svc.createTask({ title: '旧任务', planDate: '2026-12-27', priority: 1 });
  const todayTask = svc.createTask({ title: '今天的事', planDate: '2026-12-29', priority: 3 });
  const future1 = svc.createTask({ title: '明天的事', planDate: '2026-12-30', priority: 1 });
  const future2 = svc.createTask({ title: '后天的事', planDate: '2026-12-31', priority: 3 });
  const quick = svc.quickAdd('想到的事');
  const trimmed = svc.createTask({ title: '  整理桌面  ', planDate: null, priority: 2 });
  assert.equal(trimmed.title, '整理桌面');
  assert.equal(trimmed.plan_date, null);
  assert.equal(trimmed.priority, 2);

  let snap = svc.getSnapshot();
  assert.equal(snap.today, '2026-12-29');
  assert.equal(snap.tasks.inbox.length, 2);
  assert.deepEqual(snap.tasks.inbox.map((t) => t.id).sort(), [quick.id, trimmed.id].sort());
  assert.equal(snap.tasks.today_incomplete[0].id, carried.id, '顺延任务排在最前');
  assert.equal(snap.tasks.today_incomplete.find((t) => t.id === carried.id).carry_days, 2);
  assert.equal(snap.tasks.today_incomplete.find((t) => t.id === todayTask.id).carry_days, 0);
  assert.deepEqual(snap.tasks.counts, {
    inbox: 2,
    today_incomplete: 2,
    today_completed: 0,
    today_total: 2,
    planned: 2,
    open_total: 6,
    completed_total: 0,
  });
  assert.deepEqual(
    snap.tasks.planned_groups.map((g) => [g.date, g.tasks.map((t) => t.id)]),
    [
      ['2026-12-30', [future1.id]],
      ['2026-12-31', [future2.id]],
    ]
  );

  svc.setTaskDone(carried.id, true);
  snap = svc.getSnapshot();
  const done = snap.tasks.today_completed.find((t) => t.id === carried.id);
  assert.ok(done);
  assert.ok(done.completed_at);
  assert.equal(done.plan_date, '2026-12-27');
  assert.equal(snap.tasks.counts.today_completed, 1);
  assert.equal(snap.tasks.counts.today_incomplete, 1);
  assert.equal(snap.tasks.counts.today_total, 2);
  assert.equal(snap.tasks.counts.completed_total, 1);
  assert.equal(snap.tasks.counts.open_total, 5);

  // uncomplete restores it to today's incomplete list with carry days
  svc.setTaskDone(carried.id, false);
  snap = svc.getSnapshot();
  assert.equal(snap.tasks.counts.today_completed, 0);
  assert.equal(snap.tasks.today_incomplete.find((t) => t.id === carried.id).carry_days, 2);

  // next day: future1 becomes today's task, done tasks don't return
  svc.setTaskDone(carried.id, true);
  life.setNow(at(2026, 12, 30, 9, 0));
  snap = svc.getSnapshot();
  assert.equal(snap.today, '2026-12-30');
  assert.equal(snap.tasks.today_completed.length, 0);
  assert.ok(snap.tasks.today_incomplete.some((t) => t.id === future1.id));
  assert.ok(!snap.tasks.today_incomplete.some((t) => t.id === carried.id));

  // update moves planned task to inbox
  svc.updateTask(future2.id, { planDate: null, title: '改成无日期' });
  snap = svc.getSnapshot();
  assert.ok(snap.tasks.inbox.some((t) => t.id === future2.id && t.title === '改成无日期'));
  assert.throws(() => svc.updateTask('missing', { title: 'x' }), /不存在|已删除/);
  assert.throws(() => svc.deleteTask('missing'), /不存在|已删除/);
});

/* ------------------------------------------------------------------ */
/* Focus state machine                                                 */
/* ------------------------------------------------------------------ */

test('专注：任务专注完整流程（暂停/继续/完成/结算/完成任务/短休）', () => {
  const life = makeService(at(2026, 12, 29, 10, 0));
  const { svc } = life;
  const task = svc.createTask({ title: '深度工作', planDate: '2026-12-29' });

  svc.startFocus({ sourceType: 'task', sourceId: task.id });
  let timer = svc.getTimer();
  assert.equal(timer.phase, 'focus');
  assert.equal(timer.run_state, 'running');
  assert.equal(timer.source_type, 'task');
  assert.equal(timer.source_id, task.id);
  assert.equal(timer.source_title, '深度工作');
  assert.equal(timer.planned_seconds, 1500);
  assert.equal(timer.cycle_count, 0);
  assert.equal(timer.break_pending, false);
  assert.throws(() => svc.startFocus({ sourceType: 'free' }), /已有进行中的计时/);

  life.advance(60_000);
  svc.pauseTimer();
  timer = svc.getTimer();
  assert.equal(timer.run_state, 'paused');
  assert.equal(timer.remaining_ms, 1_440_000);
  assert.equal(timer.end_at, null);
  life.advance(30_000);
  assert.equal(svc.tick().changed, false);
  svc.resumeTimer();
  timer = svc.getTimer();
  assert.equal(timer.run_state, 'running');
  assert.equal(Date.parse(timer.end_at), life.now().getTime() + 1_440_000);

  life.advance(1_439_000);
  assert.equal(svc.tick().changed, false);
  life.advance(1_000);
  const result = svc.tick();
  assert.equal(result.changed, true);
  assert.equal(result.events[0].kind, 'focus-completed');

  timer = svc.getTimer();
  assert.equal(timer.phase, 'idle');
  assert.equal(timer.run_state, 'idle');
  assert.equal(timer.cycle_count, 1);
  assert.equal(timer.break_pending, true);
  assert.equal(timer.next_break_type, 'short');
  assert.equal(timer.next_break_minutes, 5);

  let snap = svc.getSnapshot();
  assert.equal(snap.focus.today_rounds, 1);
  assert.equal(snap.focus.today_minutes, 25);
  assert.equal(snap.focus.today_sessions.length, 1);
  const session = snap.focus.today_sessions[0];
  assert.equal(session.status, 'completed');
  assert.equal(session.source_title, '深度工作');
  assert.equal(session.actual_seconds, 1500);
  assert.equal(session.local_date, '2026-12-29');

  const settle = snap.settlement;
  assert.ok(settle);
  assert.equal(settle.recovered, false);
  assert.equal(settle.source_type, 'task');
  assert.equal(settle.task.id, task.id);
  assert.equal(settle.task.status, 'todo');
  assert.equal(settle.can_complete_task, true);
  assert.equal(settle.can_start_break, true);
  assert.deepEqual(settle.suggested_break, { type: 'short', minutes: 5 });
  const taskView = snap.tasks.today_incomplete.find((t) => t.id === task.id);
  assert.equal(taskView.focus_seconds, 1500);
  assert.equal(taskView.focus_minutes, 25);
  assert.equal(taskView.focus_rounds, 1);

  svc.completeTaskFromSettlement();
  snap = svc.getSnapshot();
  assert.equal(snap.settlement, null);
  assert.ok(snap.tasks.today_completed.some((t) => t.id === task.id));
  assert.equal(snap.timer.break_pending, true, '完成任务后仍保留待休息状态');

  svc.startBreak('short');
  timer = svc.getTimer();
  assert.equal(timer.phase, 'short_break');
  assert.equal(timer.run_state, 'running');
  assert.equal(timer.planned_seconds, 300);
  assert.equal(timer.cycle_count, 1);
  assert.equal(timer.break_pending, false);
  assert.throws(() => svc.startFocus({ sourceType: 'free' }), /已有进行中的计时/);

  life.advance(299_000);
  assert.equal(svc.tick().changed, false);
  life.advance(1_000);
  const breakTick = svc.tick();
  assert.equal(breakTick.changed, true);
  assert.equal(breakTick.events[0].kind, 'break-completed');
  timer = svc.getTimer();
  assert.equal(timer.phase, 'idle');
  assert.equal(timer.cycle_count, 1);
  assert.equal(timer.break_pending, false);
  assert.equal(timer.next_break_type, null);
  snap = svc.getSnapshot();
  assert.equal(snap.settlement, null);
  assert.equal(snap.focus.today_rounds, 1);

  // deleting the task keeps the session record but clears the association
  svc.deleteTask(task.id);
  const row = svc.db.prepare('SELECT source_id, status FROM focus_sessions WHERE id = ?').get(session.id);
  assert.equal(row.source_id, null);
  assert.equal(row.status, 'completed');
});

test('专注：长休循环、类型约束、长休跳过清零与重新开始新专注清零', () => {
  const life = makeService(at(2026, 12, 29, 10, 0));
  const { svc } = life;
  svc.updateSettings({ long_break_every: 2 });

  // cycle 1
  svc.startFocus({ sourceType: 'free' });
  life.advance(25 * 60_000);
  svc.tick();
  let timer = svc.getTimer();
  assert.equal(timer.cycle_count, 1);
  assert.equal(timer.next_break_type, 'short');
  svc.dismissSettlement();
  svc.startFocus({ sourceType: 'free' }); // 跳过短休直接继续
  timer = svc.getTimer();
  assert.equal(timer.phase, 'focus');
  assert.equal(timer.break_pending, false);
  assert.equal(timer.cycle_count, 1);

  // cycle 2 -> long break pending
  life.advance(25 * 60_000);
  svc.tick();
  timer = svc.getTimer();
  assert.equal(timer.cycle_count, 2);
  assert.equal(timer.break_pending, true);
  assert.equal(timer.next_break_type, 'long');
  assert.equal(timer.next_break_minutes, 15);
  let snap = svc.getSnapshot();
  assert.deepEqual(snap.settlement.suggested_break, { type: 'long', minutes: 15 });
  assert.throws(() => svc.startBreak('short'), /请开始长休/);
  svc.startBreak('long');
  timer = svc.getTimer();
  assert.equal(timer.phase, 'long_break');
  assert.equal(timer.planned_seconds, 900);
  assert.equal(timer.cycle_count, 2);
  assert.throws(() => svc.startBreak('long'), /进行中的计时|无法开始休息/);

  svc.skipBreak();
  timer = svc.getTimer();
  assert.equal(timer.phase, 'idle');
  assert.equal(timer.cycle_count, 0);
  assert.equal(timer.break_pending, false);
  snap = svc.getSnapshot();
  assert.equal(snap.settlement, null);
  assert.equal(snap.focus.today_rounds, 2);

  // long break pending + start a new focus directly -> cycle resets to 0 and pending is cleared
  svc.startFocus({ sourceType: 'free' });
  life.advance(25 * 60_000);
  svc.tick();
  assert.equal(svc.getTimer().cycle_count, 1);
  svc.dismissSettlement();
  svc.startFocus({ sourceType: 'free' });
  life.advance(25 * 60_000);
  svc.tick();
  timer = svc.getTimer();
  assert.equal(timer.cycle_count, 2);
  assert.equal(timer.next_break_type, 'long');
  assert.equal(svc.getSnapshot().settlement.can_start_break, true);
  svc.startFocus({ sourceType: 'free' });
  timer = svc.getTimer();
  assert.equal(timer.phase, 'focus');
  assert.equal(timer.cycle_count, 0);
  assert.equal(timer.break_pending, false);
  assert.equal(svc.getSnapshot().settlement, null);
  // finish cleanly with abandon
  life.advance(10_000);
  svc.abandonFocus();
  assert.equal(svc.getTimer().phase, 'idle');
  assert.equal(svc.getTimer().cycle_count, 0);
});

test('专注：放弃不计入统计，非法操作被拒绝', () => {
  const life = makeService(at(2026, 12, 29, 10, 0));
  const { svc } = life;
  assert.throws(() => svc.startBreak('short'), /没有待开始的休息/);
  assert.throws(() => svc.pauseTimer(), /没有运行中的计时|没有进行中的专注/);
  assert.throws(() => svc.resumeTimer(), /没有暂停中的计时/);
  assert.throws(() => svc.abandonFocus(), /没有进行中的专注/);

  svc.startFocus({ sourceType: 'free' });
  assert.equal(svc.getTimer().source_title, '自由专注');
  life.advance(90_000);
  svc.abandonFocus();
  const timer = svc.getTimer();
  assert.equal(timer.phase, 'idle');
  assert.equal(timer.cycle_count, 0);
  assert.equal(timer.break_pending, false);
  const snap = svc.getSnapshot();
  assert.equal(snap.settlement, null);
  assert.equal(snap.focus.today_rounds, 0);
  assert.equal(snap.focus.today_minutes, 0);
  assert.equal(snap.focus.today_sessions.length, 1);
  const session = snap.focus.today_sessions[0];
  assert.equal(session.status, 'aborted');
  assert.equal(session.local_date, null);
  assert.ok(session.actual_seconds >= 89 && session.actual_seconds <= 91, `actual=${session.actual_seconds}`);
});

/* ------------------------------------------------------------------ */
/* Focus + habit auto check-in                                         */
/* ------------------------------------------------------------------ */

test('专注打卡：完成后自动打卡、结算提示与来源保留', () => {
  const life = makeService(at(2026, 12, 29, 10, 0));
  const { svc } = life;
  const habit = svc.createHabit(habitInput({ name: '阅读', focusEnabled: true }));
  svc.startFocus({ sourceType: 'habit', sourceId: habit.id });
  let timer = svc.getTimer();
  assert.equal(timer.source_type, 'habit');
  assert.equal(timer.source_title, '阅读');

  life.advance(25 * 60_000);
  assert.equal(svc.tick().changed, true);
  let snap = svc.getSnapshot();
  const settle = snap.settlement;
  assert.equal(settle.source_type, 'habit');
  assert.equal(settle.can_complete_task, false);
  assert.equal(settle.can_start_break, true);
  assert.equal(settle.habit_checkin.state, 'success');
  assert.equal(settle.habit_checkin.name, '阅读');
  assert.equal(settle.habit_checkin.streak, 1);

  let view = snap.habits.today.find((h) => h.id === habit.id);
  assert.ok(view);
  assert.equal(view.checked_today, true);
  assert.equal(view.checkin_source, 'focus');
  assert.equal(view.current_streak, 1);
  assert.equal(view.longest_streak, 1);
  assert.equal(snap.habits.today_done, 1);

  const checkin = svc.db.prepare('SELECT * FROM habit_checkins WHERE habit_id = ?').get(habit.id);
  assert.equal(checkin.source, 'focus');
  assert.equal(checkin.focus_session_id, settle.session_id);
  assert.equal(checkin.local_date, '2026-12-29');

  assert.throws(() => svc.startFocus({ sourceType: 'habit', sourceId: habit.id }), /已完成打卡/);
  svc.dismissSettlement();

  // manual check-in during a focus session is preserved
  const h2 = svc.createHabit(habitInput({ name: '喝水', icon: 'water', color: '#3e7694', focusEnabled: true }));
  svc.startFocus({ sourceType: 'habit', sourceId: h2.id });
  life.advance(5 * 60_000);
  svc.checkInHabit(h2.id);
  life.advance(20 * 60_000);
  svc.tick();
  snap = svc.getSnapshot();
  assert.equal(snap.settlement.habit_checkin.state, 'manual');
  assert.equal(snap.settlement.habit_checkin.streak, 1);
  const manualCheckin = svc.db.prepare('SELECT * FROM habit_checkins WHERE habit_id = ?').get(h2.id);
  assert.equal(manualCheckin.source, 'manual');
  assert.equal(manualCheckin.focus_session_id, null);
  view = snap.habits.today.find((h) => h.id === h2.id);
  assert.equal(view.checkin_source, 'manual');
});

test('专注打卡：会话期间归档/删除习惯与跨日非计划日的处理', () => {
  // archived during session
  {
    const life = makeService(at(2026, 12, 29, 10, 0));
    const { svc } = life;
    const habit = svc.createHabit(habitInput({ name: '冥想', focusEnabled: true }));
    svc.startFocus({ sourceType: 'habit', sourceId: habit.id });
    life.advance(60_000);
    svc.archiveHabit(habit.id);
    assert.throws(() => svc.startFocus({ sourceType: 'habit', sourceId: habit.id }), /已有进行中的计时/);
    life.advance(24 * 60_000);
    svc.tick();
    const snap = svc.getSnapshot();
    assert.equal(snap.settlement.habit_checkin.state, 'archived');
    assert.equal(snap.settlement.habit_checkin.habit_id, habit.id);
    assert.equal(svc.db.prepare('SELECT COUNT(*) AS n FROM habit_checkins WHERE habit_id = ?').get(habit.id).n, 0);
    assert.equal(snap.focus.today_rounds, 1);
    assert.ok(snap.habits.archived.some((h) => h.id === habit.id));
    assert.throws(() => svc.startFocus({ sourceType: 'habit', sourceId: habit.id }), /已归档/);
  }

  // deleted during session
  {
    const life = makeService(at(2026, 12, 29, 10, 0));
    const { svc } = life;
    const habit = svc.createHabit(habitInput({ name: '写日记', focusEnabled: true }));
    svc.startFocus({ sourceType: 'habit', sourceId: habit.id });
    svc.deleteHabit(habit.id);
    life.advance(25 * 60_000);
    svc.tick();
    const snap = svc.getSnapshot();
    assert.equal(snap.settlement.habit_checkin.state, 'missing');
    const session = svc.db.prepare('SELECT * FROM focus_sessions ORDER BY ended_at DESC').get();
    assert.equal(session.status, 'completed');
    assert.equal(session.source_type, 'habit');
    assert.equal(session.source_id, null);
  }

  // started Monday 23:50, finishes Tuesday 00:15 -> not scheduled on completion day
  {
    const life = makeService(at(2026, 12, 28, 23, 50));
    const { svc } = life;
    const habit = svc.createHabit(
      habitInput({ name: '周一复盘', scheduleType: 'weekdays', weekdays: [1], focusEnabled: true })
    );
    svc.startFocus({ sourceType: 'habit', sourceId: habit.id });
    life.advance(25 * 60_000);
    svc.tick();
    const snap = svc.getSnapshot();
    assert.equal(snap.today, '2026-12-29');
    assert.equal(snap.settlement.habit_checkin.state, 'not_scheduled');
    assert.equal(snap.settlement.local_date, '2026-12-29');
    assert.equal(svc.db.prepare('SELECT COUNT(*) AS n FROM habit_checkins WHERE habit_id = ?').get(habit.id).n, 0);
    assert.equal(snap.focus.today_sessions.length, 1);
    assert.ok(snap.habits.rest.some((h) => h.id === habit.id));
    assert.throws(() => svc.checkInHabit(habit.id), /今天无需/);
  }
});

/* ------------------------------------------------------------------ */
/* Habits, streaks & detail                                            */
/* ------------------------------------------------------------------ */

test('连续天数：按计划回溯、今天未打卡不提前中断、最长连续忽略未完成今天', () => {
  const daily = {
    schedule_type: 'daily',
    weekdays: '[]',
    created_at: at(2026, 12, 20, 9, 0).toISOString(),
  };
  const s1 = new Set(['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28']);
  assert.deepEqual(computeStreaks(daily, s1, '2026-12-29'), { current: 4, longest: 4 });
  assert.deepEqual(computeStreaks(daily, new Set([...s1, '2026-12-29']), '2026-12-29'), { current: 5, longest: 5 });

  const gapped = new Set(['2026-12-25', '2026-12-26', '2026-12-28']);
  assert.deepEqual(computeStreaks(daily, gapped, '2026-12-29'), { current: 1, longest: 2 });
  assert.deepEqual(computeStreaks(daily, new Set([...gapped, '2026-12-29']), '2026-12-29'), {
    current: 2,
    longest: 2,
  });
  assert.deepEqual(computeStreaks(daily, new Set(), '2026-12-29'), { current: 0, longest: 0 });

  const weekly = {
    schedule_type: 'weekdays',
    weekdays: '[1,3,5]',
    created_at: at(2026, 12, 14, 9, 0).toISOString(),
  };
  const weeklySet = new Set(['2026-12-14', '2026-12-16', '2026-12-18', '2026-12-21', '2026-12-23', '2026-12-25']);
  assert.deepEqual(computeStreaks(weekly, weeklySet, '2026-12-26'), { current: 6, longest: 6 });
  assert.deepEqual(computeStreaks(weekly, new Set([...weeklySet, '2026-12-28']), '2026-12-29'), {
    current: 7,
    longest: 7,
  });
  const weeklyGap = new Set(['2026-12-14', '2026-12-16', '2026-12-21', '2026-12-23', '2026-12-25', '2026-12-28']);
  assert.deepEqual(computeStreaks(weekly, weeklyGap, '2026-12-29'), { current: 4, longest: 4 });
});

test('习惯：校验、创建、更新计划、打卡幂等、归档恢复、删除与月历统计', () => {
  const life = makeService(at(2026, 12, 29, 10, 0));
  const { svc } = life;

  assert.throws(() => svc.createHabit({ name: '  ' }), /请输入习惯名称/);
  assert.throws(() => svc.createHabit(habitInput({ icon: 'bad' })), /图标/);
  assert.throws(() => svc.createHabit(habitInput({ color: '#000000' })), /颜色/);
  assert.throws(() => svc.createHabit(habitInput({ scheduleType: 'weekdays', weekdays: [] })), /至少选择/);
  assert.throws(() => svc.createHabit(habitInput({ scheduleType: 'weekdays', weekdays: [8] })), /周一至周日/);
  assert.throws(() => svc.createHabit(habitInput({ reminderTime: '25:00' })), /提醒时间/);

  const habit = svc.createHabit(
    habitInput({
      name: '  每周运动  ',
      icon: 'run',
      color: '#3E7694',
      scheduleType: 'weekdays',
      weekdays: [5, 1, 3, 3],
      focusEnabled: 1,
      reminderTime: '20:30',
    })
  );
  assert.equal(habit.name, '每周运动');
  assert.deepEqual(habit.weekdays, [1, 3, 5]);
  assert.equal(habit.icon, 'run');
  assert.equal(habit.color, '#3e7694');
  assert.equal(habit.focus_enabled, true);
  assert.equal(habit.reminder_time, '20:30');
  assert.equal(habit.scheduled_today, false, '2026-12-29 周二不在周一三五计划内');
  assert.equal(habit.created_at, life.now().toISOString());
  assert.throws(() => svc.checkInHabit(habit.id), /今天无需/);
  let snap = svc.getSnapshot();
  assert.equal(snap.habits.today_total, 0);
  assert.equal(snap.habits.rest.length, 1);

  const updated = svc.updateHabit(habit.id, { scheduleType: 'daily' });
  assert.deepEqual(updated.weekdays, []);
  assert.equal(updated.scheduled_today, true);
  snap = svc.getSnapshot();
  assert.equal(snap.habits.today_total, 1);
  assert.equal(snap.habits.rest.length, 0);

  const checked = svc.checkInHabit(habit.id);
  assert.equal(checked.checked_today, true);
  assert.equal(checked.checkin_source, 'manual');
  const checkedAgain = svc.checkInHabit(habit.id);
  assert.equal(checkedAgain.checked_today, true);
  assert.equal(svc.db.prepare('SELECT COUNT(*) AS n FROM habit_checkins WHERE habit_id = ?').get(habit.id).n, 1);

  const detail = svc.getHabitDetail(habit.id, '2026-12');
  assert.equal(detail.month, '2026-12');
  assert.equal(detail.today, '2026-12-29');
  assert.equal(detail.created_date, '2026-12-29');
  assert.deepEqual(detail.checkin_dates, ['2026-12-29']);
  assert.equal(detail.calendar.start, '2026-12-01');
  assert.equal(detail.calendar.end, '2026-12-31');
  assert.equal(detail.calendar.days, 31);
  assert.equal(detail.calendar.first_weekday, 2);
  assert.equal(detail.stats.current_streak, 1);
  assert.equal(detail.stats.longest_streak, 1);
  assert.equal(detail.stats.month_checked, 1);
  assert.equal(detail.stats.month_due, 1);
  assert.equal(detail.stats.month_rate, 1);
  const prev = svc.getHabitDetail(habit.id, '2026-11');
  assert.equal(prev.stats.month_due, 0);
  assert.equal(prev.stats.month_rate, null);
  assert.throws(() => svc.getHabitDetail(habit.id, '2026-13'), /月份/);
  assert.throws(() => svc.getHabitDetail('missing', '2026-12'), /不存在|已删除/);

  const unchecked = svc.uncheckHabit(habit.id);
  assert.equal(unchecked.checked_today, false);
  assert.equal(unchecked.current_streak, 0);

  svc.archiveHabit(habit.id);
  assert.throws(() => svc.checkInHabit(habit.id), /已归档/);
  snap = svc.getSnapshot();
  assert.equal(snap.habits.archived.length, 1);
  assert.equal(snap.habits.today_total, 0);
  svc.unarchiveHabit(habit.id);
  snap = svc.getSnapshot();
  assert.equal(snap.habits.archived.length, 0);
  assert.equal(snap.habits.today_total, 1);

  svc.checkInHabit(habit.id);
  svc.deleteHabit(habit.id);
  assert.equal(svc.db.prepare('SELECT COUNT(*) AS n FROM habit_checkins').get().n, 0);
  assert.throws(() => svc.getHabitDetail(habit.id, '2026-12'), /不存在|已删除/);
  snap = svc.getSnapshot();
  assert.equal(snap.habits.today.length, 0);
  assert.equal(snap.habits.archived.length, 0);
});

test('提醒收集：只在到期、应打卡、未打卡且当天未提醒时返回一次', () => {
  const life = makeService(at(2026, 12, 29, 19, 0));
  const { svc } = life;
  svc.updateSettings({ notifications_enabled: true });

  const read = svc.createHabit(habitInput({ name: '阅读', reminderTime: '20:00' }));
  const water = svc.createHabit(habitInput({ name: '喝水', icon: 'water', reminderTime: '19:30' }));
  const early = svc.createHabit(habitInput({ name: '早起', icon: 'sun', reminderTime: '08:00' }));
  const monday = svc.createHabit(
    habitInput({ name: '周一复盘', scheduleType: 'weekdays', weekdays: [1], reminderTime: '19:00' })
  );
  svc.createHabit(habitInput({ name: '静音习惯', reminderTime: '19:00' }));
  svc.archiveHabit(svc.getSnapshot().habits.today.find((h) => h.name === '静音习惯').id);

  // 19:00: 19:30 not due yet; 08:00 skipped by minTime; weekly not scheduled; archived skipped
  assert.deepEqual(svc.collectReminders(life.now(), { minTime: '19:00' }), []);
  // still 19:00, without minTime: early habit is due
  assert.deepEqual(svc.collectReminders(life.now()).map((r) => r.name), ['早起']);
  assert.deepEqual(svc.collectReminders(life.now()), [], '同一天不重复提醒');

  life.setNow(at(2026, 12, 29, 19, 30));
  const due = svc.collectReminders(life.now(), { minTime: '19:00' });
  assert.deepEqual(due.map((r) => r.name), ['喝水']);
  assert.equal(due[0].habit_id, water.id);
  assert.equal(due[0].streak, 0);

  // checked habits are skipped
  svc.checkInHabit(read.id);
  life.setNow(at(2026, 12, 29, 20, 5));
  assert.deepEqual(svc.collectReminders(life.now(), { minTime: '19:00' }), []);
  // uncheck and try again -> already reminded once today (lifetime by last_reminded_date test with a new habit)
  const late = svc.createHabit(habitInput({ name: '拉伸', icon: 'stretch', reminderTime: '20:00' }));
  assert.deepEqual(svc.collectReminders(life.now(), { minTime: '18:00' }).map((r) => r.habit_id), [late.id]);
  assert.deepEqual(svc.collectReminders(life.now(), { minTime: '18:00' }), []);

  // notifications disabled -> nothing
  svc.updateSettings({ notifications_enabled: false });
  const blocked = svc.createHabit(habitInput({ name: '写日记', reminderTime: '20:00' }));
  assert.deepEqual(svc.collectReminders(life.now(), { minTime: '18:00' }), []);
  assert.ok(blocked.id);
  assert.ok(early.id && monday.id);
});

/* ------------------------------------------------------------------ */
/* Recovery on startup                                                 */
/* ------------------------------------------------------------------ */

test('恢复：任务专注在关闭期间到期 -> 幂等结算，任务不自动完成，不进入待休息', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shiyu-test-'));
  const dbPath = path.join(dir, 'shiyu.db');
  try {
    let clock = at(2026, 12, 29, 10, 0);
    const mk = () =>
      new ShiyuService({ dbPath, now: () => new Date(clock.getTime()), appVersion: '1.0.0', dataPath: dir });

    const s1 = mk();
    const task = s1.createTask({ title: '恢复任务', planDate: '2026-12-29' });
    s1.startFocus({ sourceType: 'task', sourceId: task.id });
    s1.close();

    clock = at(2026, 12, 29, 10, 30);
    const s2 = mk();
    let timer = s2.getTimer();
    assert.equal(timer.phase, 'idle');
    assert.equal(timer.break_pending, false);
    assert.equal(timer.cycle_count, 1);
    let snap = s2.getSnapshot();
    const settle = snap.settlement;
    assert.ok(settle);
    assert.equal(settle.recovered, true);
    assert.equal(settle.source_type, 'task');
    assert.equal(settle.task.status, 'todo');
    assert.equal(settle.can_complete_task, false);
    assert.equal(settle.can_start_break, false);
    assert.equal(settle.suggested_break.type, 'short');
    assert.equal(snap.focus.today_rounds, 1);
    assert.equal(snap.focus.today_minutes, 25);
    assert.equal(snap.focus.today_sessions.length, 1);
    assert.equal(snap.focus.today_sessions[0].status, 'completed');
    assert.equal(snap.tasks.today_completed.length, 0);
    assert.equal(snap.tasks.today_incomplete.find((t) => t.id === task.id).focus_minutes, 25);
    assert.equal(s2.tick().changed, false);
    s2.close();

    // third launch: no duplicate settlement record or session
    clock = at(2026, 12, 29, 10, 40);
    const s3 = mk();
    snap = s3.getSnapshot();
    assert.equal(snap.settlement, null);
    assert.equal(snap.focus.today_sessions.length, 1);
    assert.equal(snap.focus.today_rounds, 1);
    assert.equal(snap.tasks.today_incomplete.find((t) => t.id === task.id).status, 'todo');
    assert.equal(s3.getTimer().phase, 'idle');
    s3.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('恢复：习惯专注在关闭期间到期 -> 自动补打卡并保留连续天数', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shiyu-test-'));
  const dbPath = path.join(dir, 'shiyu.db');
  try {
    let clock = at(2026, 12, 29, 10, 0);
    const mk = () =>
      new ShiyuService({ dbPath, now: () => new Date(clock.getTime()), appVersion: '1.0.0', dataPath: dir });

    const s1 = mk();
    const habit = s1.createHabit(habitInput({ name: '晨间拉伸', icon: 'stretch', focusEnabled: true }));
    s1.startFocus({ sourceType: 'habit', sourceId: habit.id });
    s1.close();

    clock = at(2026, 12, 29, 10, 30);
    const s2 = mk();
    const snap = s2.getSnapshot();
    assert.ok(snap.settlement);
    assert.equal(snap.settlement.recovered, true);
    assert.equal(snap.settlement.habit_checkin.state, 'success');
    assert.equal(snap.settlement.habit_checkin.streak, 1);
    const view = snap.habits.today.find((h) => h.id === habit.id);
    assert.equal(view.checked_today, true);
    assert.equal(view.checkin_source, 'focus');
    assert.equal(view.current_streak, 1);
    assert.equal(s2.getTimer().break_pending, false);
    s2.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('恢复：未到期的运行中专注继续运行，异常退出的休息直接丢弃', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shiyu-test-'));
  const dbPath = path.join(dir, 'shiyu.db');
  try {
    let clock = at(2026, 12, 29, 10, 0);
    const mk = () =>
      new ShiyuService({ dbPath, now: () => new Date(clock.getTime()), appVersion: '1.0.0', dataPath: dir });

    const s1 = mk();
    s1.startFocus({ sourceType: 'free' });
    s1.close();

    clock = at(2026, 12, 29, 10, 10);
    const s2 = mk();
    const timer = s2.getTimer();
    assert.equal(timer.phase, 'focus');
    assert.equal(timer.run_state, 'running');
    assert.equal(s2.getSnapshot().settlement, null);
    assert.equal(s2.tick().changed, false);
    clock = at(2026, 12, 29, 10, 25, 1);
    assert.equal(s2.tick().changed, true);
    const snap = s2.getSnapshot();
    assert.ok(snap.settlement);
    assert.equal(snap.settlement.recovered, false);
    assert.equal(snap.settlement.source_type, 'free');
    assert.equal(snap.settlement.can_start_break, true);
    assert.equal(snap.focus.today_rounds, 1);

    s2.dismissSettlement();
    s2.startBreak('short');
    s2.close();

    clock = at(2026, 12, 29, 10, 27);
    const s3 = mk();
    const afterBreak = s3.getTimer();
    assert.equal(afterBreak.phase, 'idle');
    assert.equal(afterBreak.run_state, 'idle');
    assert.equal(afterBreak.break_pending, false);
    assert.equal(afterBreak.cycle_count, 1);
    const snap3 = s3.getSnapshot();
    assert.equal(snap3.settlement, null);
    assert.equal(snap3.focus.today_rounds, 1);
    assert.equal(snap3.focus.today_sessions.length, 1);
    s3.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/* ------------------------------------------------------------------ */
/* Settings, export & reset                                            */
/* ------------------------------------------------------------------ */

test('自定义专注时长：用于新会话并写入持久化记录与全部历史', () => {
  const life = makeService(at(2026, 12, 29, 10, 0));
  const { svc } = life;
  assert.equal(svc.updateSettings({ focus_minutes: 7 }).focus_minutes, 7);
  svc.startFocus({ sourceType: 'free' });
  const timer = svc.getTimer();
  assert.equal(timer.planned_seconds, 420);
  life.advance(7 * 60_000);
  assert.equal(svc.tick().changed, true);
  assert.equal(svc.getSnapshot().settlement.actual_seconds, 420);
  svc.dismissSettlement();

  // next day, custom duration persists; aborted session is also recorded
  life.setNow(at(2026, 12, 30, 9, 0));
  assert.equal(svc.getSettings().focus_minutes, 7);
  svc.startFocus({ sourceType: 'free' });
  assert.equal(svc.getTimer().planned_seconds, 420);
  life.advance(60_000);
  svc.abandonFocus();

  const history = svc.getFocusHistory(100);
  assert.equal(history.total_rounds, 1);
  assert.equal(history.total_seconds, 420);
  assert.equal(history.total_minutes, 7);
  assert.equal(history.sessions.length, 2);
  assert.equal(history.sessions[0].status, 'aborted');
  assert.equal(history.sessions[0].local_date, null);
  assert.equal(history.sessions[1].status, 'completed');
  assert.equal(history.sessions[1].local_date, '2026-12-29');
  assert.equal(history.sessions[1].planned_seconds, 420);
  const limited = svc.getFocusHistory(1);
  assert.equal(limited.sessions.length, 1);
  assert.equal(limited.total_rounds, 1);
  assert.equal(limited.total_minutes, 7);
});

test('设置校验与更新、导出 JSON 与清空重置', () => {
  const life = makeService(at(2026, 12, 29, 10, 0));
  const { svc } = life;

  const defaults = svc.getSettings();
  assert.equal(defaults.focus_minutes, DEFAULT_SETTINGS.focus_minutes);
  assert.equal(defaults.theme, DEFAULT_SETTINGS.theme);
  assert.equal(defaults.onboarded, false);

  assert.throws(() => svc.updateSettings({ focus_minutes: 0 }), /1–180/);
  assert.throws(() => svc.updateSettings({ focus_minutes: 181 }), /1–180/);
  assert.throws(() => svc.updateSettings({ short_break_minutes: 0 }), /1–60/);
  assert.throws(() => svc.updateSettings({ long_break_minutes: 91 }), /1–90/);
  assert.throws(() => svc.updateSettings({ long_break_every: 1 }), /2–8/);
  assert.throws(() => svc.updateSettings({ daily_goal_sessions: 13 }), /1–12/);
  assert.throws(() => svc.updateSettings({ theme: 'blue' }), /主题/);
  assert.throws(() => svc.updateSettings({ sound_name: 'drum' }), /提示音/);
  assert.throws(() => svc.updateSettings({ notifications_enabled: 'yes' }), /通知开关/);

  const revBefore = svc.getSnapshot().revision;
  const updated = svc.updateSettings({
    focus_minutes: 30,
    short_break_minutes: 6,
    long_break_minutes: 20,
    long_break_every: 3,
    daily_goal_sessions: 5,
    sound_enabled: 0,
    sound_name: 'chime',
    notifications_enabled: false,
    theme: 'dark',
    onboarded: true,
  });
  assert.equal(updated.focus_minutes, 30);
  assert.equal(updated.short_break_minutes, 6);
  assert.equal(updated.long_break_minutes, 20);
  assert.equal(updated.long_break_every, 3);
  assert.equal(updated.daily_goal_sessions, 5);
  assert.equal(updated.sound_enabled, false);
  assert.equal(updated.sound_name, 'chime');
  assert.equal(updated.notifications_enabled, false);
  assert.equal(updated.theme, 'dark');
  assert.equal(updated.onboarded, true);
  assert.ok(svc.getSnapshot().revision > revBefore);
  assert.equal(svc.getSettings().focus_minutes, 30);

  // prepare data
  const task = svc.createTask({ title: '导出任务', planDate: '2026-12-29' });
  const habit = svc.createHabit(habitInput({ name: '导出习惯', focusEnabled: true }));
  svc.checkInHabit(habit.id);
  svc.startFocus({ sourceType: 'task', sourceId: task.id });
  life.advance(30 * 60_000);
  svc.tick();
  svc.completeTaskFromSettlement();

  const exported = svc.buildExport();
  assert.equal(exported.schemaVersion, 1);
  assert.equal(exported.app, '时屿');
  assert.equal(exported.exportedAt, life.now().toISOString());
  assert.equal(exported.tasks.length, 1);
  assert.equal(exported.tasks[0].title, '导出任务');
  assert.equal(exported.habits.length, 1);
  assert.equal(exported.habits[0].weekdays.join(','), '');
  assert.equal(exported.habits[0].focus_enabled, true);
  assert.equal(exported.checkins.length, 1);
  assert.equal(exported.focusSessions.length, 1);
  assert.equal(exported.focusSessions[0].status, 'completed');
  assert.equal(exported.focusSessions[0].actual_seconds, 1800);
  assert.equal(exported.settings.focus_minutes, 30);
  assert.equal(exported.settings.theme, 'dark');
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(exported)));

  // reset while a timer is running
  svc.dismissSettlement();
  svc.startFocus({ sourceType: 'free' });
  const snap = svc.resetAll();
  assert.equal(snap.tasks.counts.open_total, 0);
  assert.equal(snap.tasks.today_incomplete.length, 0);
  assert.equal(snap.habits.today.length, 0);
  assert.equal(snap.habits.archived.length, 0);
  assert.equal(snap.focus.today_sessions.length, 0);
  assert.equal(snap.focus.today_rounds, 0);
  assert.equal(snap.timer.phase, 'idle');
  assert.equal(snap.timer.cycle_count, 0);
  assert.equal(snap.timer.break_pending, false);
  assert.equal(snap.settlement, null);
  assert.equal(snap.settings.onboarded, false);
  assert.equal(snap.settings.focus_minutes, DEFAULT_SETTINGS.focus_minutes);
  assert.equal(snap.settings.theme, DEFAULT_SETTINGS.theme);
  assert.equal(snap.settings.notifications_enabled, !!DEFAULT_SETTINGS.notifications_enabled);
  assert.equal(svc.db.prepare('SELECT COUNT(*) AS n FROM tasks').get().n, 0);
  assert.equal(svc.db.prepare('SELECT COUNT(*) AS n FROM habits').get().n, 0);
  assert.equal(svc.db.prepare('SELECT COUNT(*) AS n FROM habit_checkins').get().n, 0);
  assert.equal(svc.db.prepare('SELECT COUNT(*) AS n FROM focus_sessions').get().n, 0);
});
