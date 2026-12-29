'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA_VERSION = 1;

const DEFAULT_SETTINGS = Object.freeze({
  focus_minutes: 25,
  short_break_minutes: 5,
  long_break_minutes: 15,
  long_break_every: 4,
  sound_enabled: 1,
  sound_name: 'bell',
  notifications_enabled: 1,
  quick_capture_enabled: 1,
  daily_goal_sessions: 4,
  theme: 'system',
  onboarded: 0,
});

const SCHEMA_V1 = `
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  plan_date TEXT,
  priority INTEGER NOT NULL DEFAULT 0 CHECK(priority BETWEEN 0 AND 3),
  status TEXT NOT NULL DEFAULT 'todo' CHECK(status IN ('todo', 'done')),
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tasks_status_plan ON tasks(status, plan_date);
CREATE INDEX IF NOT EXISTS idx_tasks_completed ON tasks(completed_at);

CREATE TABLE IF NOT EXISTS habits (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon TEXT NOT NULL,
  color TEXT NOT NULL,
  schedule_type TEXT NOT NULL CHECK(schedule_type IN ('daily', 'weekdays')),
  weekdays TEXT NOT NULL DEFAULT '[]',
  focus_enabled INTEGER NOT NULL DEFAULT 0,
  reminder_time TEXT,
  last_reminded_date TEXT,
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS habit_checkins (
  id TEXT PRIMARY KEY,
  habit_id TEXT NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  local_date TEXT NOT NULL,
  checked_at TEXT NOT NULL,
  source TEXT NOT NULL CHECK(source IN ('manual', 'focus')),
  focus_session_id TEXT,
  UNIQUE(habit_id, local_date)
);
CREATE INDEX IF NOT EXISTS idx_checkins_habit_date ON habit_checkins(habit_id, local_date);

CREATE TABLE IF NOT EXISTS focus_sessions (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL CHECK(source_type IN ('task', 'habit', 'free')),
  source_id TEXT,
  source_title_snapshot TEXT NOT NULL DEFAULT '',
  started_at TEXT NOT NULL,
  ended_at TEXT NOT NULL,
  planned_seconds INTEGER NOT NULL,
  actual_seconds INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('completed', 'aborted')),
  local_date TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_source ON focus_sessions(source_type, source_id);
CREATE INDEX IF NOT EXISTS idx_sessions_status_date ON focus_sessions(status, local_date);

CREATE TABLE IF NOT EXISTS timer_state (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  phase TEXT NOT NULL DEFAULT 'idle' CHECK(phase IN ('idle', 'focus', 'short_break', 'long_break')),
  run_state TEXT NOT NULL DEFAULT 'idle' CHECK(run_state IN ('idle', 'running', 'paused')),
  session_id TEXT,
  source_type TEXT,
  source_id TEXT,
  source_title_snapshot TEXT,
  planned_seconds INTEGER,
  started_at TEXT,
  end_at TEXT,
  remaining_ms INTEGER,
  cycle_count INTEGER NOT NULL DEFAULT 0,
  break_pending INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  focus_minutes INTEGER NOT NULL DEFAULT 25,
  short_break_minutes INTEGER NOT NULL DEFAULT 5,
  long_break_minutes INTEGER NOT NULL DEFAULT 15,
  long_break_every INTEGER NOT NULL DEFAULT 4,
  sound_enabled INTEGER NOT NULL DEFAULT 1,
  sound_name TEXT NOT NULL DEFAULT 'bell',
  notifications_enabled INTEGER NOT NULL DEFAULT 1,
  quick_capture_enabled INTEGER NOT NULL DEFAULT 1,
  daily_goal_sessions INTEGER NOT NULL DEFAULT 4,
  theme TEXT NOT NULL DEFAULT 'system',
  onboarded INTEGER NOT NULL DEFAULT 0,
  schema_version INTEGER NOT NULL DEFAULT 1
);
`;

function migrate(db, dbPath) {
  const version = db.prepare('PRAGMA user_version').get().user_version;
  if (version >= SCHEMA_VERSION) return;

  if (version > 0 && dbPath !== ':memory:' && fs.existsSync(dbPath)) {
    const backupPath = `${dbPath}.backup-v${version}-${Date.now()}`;
    fs.copyFileSync(dbPath, backupPath);
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    if (version < 1) db.exec(SCHEMA_V1);
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function seedRows(db, nowIso) {
  const s = DEFAULT_SETTINGS;
  db.prepare(
    `INSERT OR IGNORE INTO timer_state (id, phase, run_state, cycle_count, break_pending, updated_at)
     VALUES (1, 'idle', 'idle', 0, 0, ?)`
  ).run(nowIso);
  db.prepare(
    `INSERT OR IGNORE INTO app_settings
      (id, focus_minutes, short_break_minutes, long_break_minutes, long_break_every,
       sound_enabled, sound_name, notifications_enabled, quick_capture_enabled,
       daily_goal_sessions, theme, onboarded, schema_version)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    s.focus_minutes,
    s.short_break_minutes,
    s.long_break_minutes,
    s.long_break_every,
    s.sound_enabled,
    s.sound_name,
    s.notifications_enabled,
    s.quick_capture_enabled,
    s.daily_goal_sessions,
    s.theme,
    s.onboarded,
    SCHEMA_VERSION
  );
}

function openDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 3000;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
  }
  migrate(db, dbPath);
  seedRows(db, new Date().toISOString());
  return db;
}

function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback failure
    }
    throw err;
  }
}

module.exports = {
  SCHEMA_VERSION,
  DEFAULT_SETTINGS,
  openDatabase,
  transaction,
};
