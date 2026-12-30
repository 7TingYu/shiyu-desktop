'use strict';

const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  Notification,
  globalShortcut,
  ipcMain,
  dialog,
  screen,
  nativeImage,
  shell,
} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { ShiyuService } = require('./lib/service.cjs');
const { localDateOf } = require('./lib/time.cjs');

const QUICK_SHORTCUT = 'CommandOrControl+Shift+Space';
const APP_TITLE = '时屿';

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const customDataDir = process.env.SHIYU_USER_DATA;
const userDataPath = customDataDir || path.join(app.getPath('appData'), 'Shiyu');
app.setPath('userData', userDataPath);

if (process.platform === 'win32') {
  app.setAppUserModelId(app.isPackaged ? 'com.shiyu.desktop' : process.execPath);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let service = null;
let mainWindow = null;
let quickWindow = null;
let alertWindow = null;
let currentAlert = null;
let alertHideTimer = null;
let alertSeq = 0;
let tray = null;
let isQuitting = false;
let firstHideNoticeShown = false;
let quickShortcutRegistered = false;
let quickShortcutDesired = true;
let tickInterval = null;
let reminderInterval = null;
let trayTooltipInterval = null;
let quickShownPending = false;
let windowStateSaveTimer = null;
let reminderBootTime = null;
let reminderFirstCheck = true;
const activeNotifications = new Set();

const assetPath = (...parts) => path.join(__dirname, 'assets', ...parts);
const preloadPath = path.join(__dirname, 'preload.cjs');
const distIndex = path.join(__dirname, '..', 'dist', 'index.html');
const devUrl = process.env.VITE_DEV_SERVER_URL;
const quickCaptureDesired = () => !!service && service.getSettings().quick_capture_enabled;

/* ------------------------------------------------------------------ */
/* Window state persistence                                            */
/* ------------------------------------------------------------------ */

const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');

function readWindowState() {
  try {
    const raw = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    if (raw && Number.isFinite(raw.width) && Number.isFinite(raw.height)) return raw;
  } catch {
    // ignore
  }
  return null;
}

function isBoundsVisible(bounds) {
  try {
    return screen.getAllDisplays().some((display) => {
      const wa = display.workArea;
      const overlapX = Math.min(bounds.x + bounds.width, wa.x + wa.width) - Math.max(bounds.x, wa.x);
      const overlapY = Math.min(bounds.y + bounds.height, wa.y + wa.height) - Math.max(bounds.y, wa.y);
      return overlapX >= 120 && overlapY >= 80;
    });
  } catch {
    return false;
  }
}

function saveWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    const normal = mainWindow.getNormalBounds();
    const payload = {
      x: normal.x,
      y: normal.y,
      width: normal.width,
      height: normal.height,
      maximized: mainWindow.isMaximized(),
    };
    fs.writeFileSync(stateFile(), JSON.stringify(payload));
  } catch {
    // ignore persistence errors
  }
}

function scheduleWindowStateSave() {
  clearTimeout(windowStateSaveTimer);
  windowStateSaveTimer = setTimeout(saveWindowState, 350);
}

/* ------------------------------------------------------------------ */
/* Windows                                                             */
/* ------------------------------------------------------------------ */

function loadRenderer(win, query = null) {
  const qs = query ? `?${new URLSearchParams(query).toString()}` : '';
  if (devUrl) {
    win.loadURL(`${devUrl}${qs}`);
  } else {
    win.loadFile(distIndex, query ? { query } : undefined);
  }
}

function hardenWebContents(win) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    const allowed = devUrl ? url.startsWith(devUrl) : url.startsWith('file://');
    if (!allowed) event.preventDefault();
  });
  if (!app.isPackaged) {
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'F12') {
        win.webContents.toggleDevTools();
        event.preventDefault();
      }
    });
  }
}

function createMainWindow() {
  const saved = readWindowState();
  const valid = saved && isBoundsVisible(saved);
  const options = {
    width: valid ? Math.max(960, saved.width) : 1180,
    height: valid ? Math.max(620, saved.height) : 760,
    minWidth: 960,
    minHeight: 620,
    show: false,
    title: APP_TITLE,
    backgroundColor: '#fbf8f2',
    icon: assetPath('icon.ico'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: false,
    },
  };
  if (valid) {
    options.x = saved.x;
    options.y = saved.y;
  } else {
    options.center = true;
  }
  mainWindow = new BrowserWindow(options);
  hardenWebContents(mainWindow);

  mainWindow.once('ready-to-show', () => {
    if (valid && saved.maximized) mainWindow.maximize();
    mainWindow.show();
    mainWindow.focus();
  });

  mainWindow.on('resize', scheduleWindowStateSave);
  mainWindow.on('move', scheduleWindowStateSave);
  mainWindow.on('maximize', scheduleWindowStateSave);
  mainWindow.on('unmaximize', scheduleWindowStateSave);

  mainWindow.on('close', (event) => {
    if (isQuitting) return;
    event.preventDefault();
    saveWindowState();
    mainWindow.hide();
    if (!firstHideNoticeShown) {
      firstHideNoticeShown = true;
      showNotification({
        title: '时屿仍在托盘运行',
        body: '专注计时与习惯提醒不会中断，点击托盘图标可重新打开。',
        silent: true,
      });
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  loadRenderer(mainWindow);
}

function createQuickWindow() {
  quickWindow = new BrowserWindow({
    width: 600,
    height: 112,
    frame: false,
    transparent: true,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    focusable: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    title: '快速收集',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });
  hardenWebContents(quickWindow);
  quickWindow.setAlwaysOnTop(true, 'floating');
  quickWindow.on('blur', () => {
    if (quickWindow && !quickWindow.isDestroyed() && quickWindow.isVisible()) quickWindow.hide();
  });
  quickWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      quickWindow.hide();
    }
  });
  loadRenderer(quickWindow, { window: 'quick' });
}

function createAlertWindow() {
  if (alertWindow && !alertWindow.isDestroyed()) return alertWindow;
  alertWindow = new BrowserWindow({
    width: 396,
    height: 188,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    focusable: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    title: '时屿提示',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });
  hardenWebContents(alertWindow);
  alertWindow.setAlwaysOnTop(true, 'floating');
  alertWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      hideAlert();
    }
  });
  alertWindow.on('closed', () => {
    alertWindow = null;
  });
  loadRenderer(alertWindow, { window: 'alert' });
  return alertWindow;
}

function positionAlertWindow() {
  if (!alertWindow || alertWindow.isDestroyed()) return;
  try {
    const display =
      mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()
        ? screen.getDisplayMatching(mainWindow.getBounds())
        : screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const wa = display.workArea;
    const [w, h] = alertWindow.getSize();
    const x = Math.round(wa.x + wa.width - w - 16);
    const y = Math.round(wa.y + wa.height - h - 16);
    alertWindow.setPosition(x, y, false);
  } catch {
    // ignore positioning errors
  }
}

function hideAlert() {
  clearTimeout(alertHideTimer);
  alertHideTimer = null;
  currentAlert = null;
  if (alertWindow && !alertWindow.isDestroyed() && alertWindow.isVisible()) {
    try {
      alertWindow.hide();
    } catch {
      // ignore
    }
  }
}

function presentAlert(payload) {
  try {
    const win = createAlertWindow();
    if (!win) return false;
    currentAlert = payload;
    clearTimeout(alertHideTimer);
    const reveal = () => {
      if (!win || win.isDestroyed() || currentAlert !== payload) return;
      positionAlertWindow();
      try {
        win.webContents.send('alert:show', payload);
      } catch {
        // ignore
      }
      try {
        win.showInactive();
        win.setAlwaysOnTop(true, 'floating');
      } catch {
        return;
      }
      clearTimeout(alertHideTimer);
      alertHideTimer = setTimeout(() => hideAlert(), 18000);
    };
    if (win.webContents.isLoadingMainFrame()) {
      win.webContents.once('did-finish-load', () => setTimeout(reveal, 90));
    } else {
      setTimeout(reveal, 30);
    }
    return true;
  } catch {
    return false;
  }
}

function showMainWindow(nav = null, focusView = false) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
  if (nav || focusView) {
    const send = () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      mainWindow.webContents.send('app:navigate', { ...(nav || {}), focusView: !!focusView });
    };
    if (mainWindow.webContents.isLoading()) mainWindow.webContents.once('did-finish-load', send);
    else send();
  }
}

function openFocusView() {
  showMainWindow({ tab: 'focus' }, true);
}

function positionQuickWindow() {
  if (!quickWindow || quickWindow.isDestroyed()) return;
  try {
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const wa = display.workArea;
    const [w, h] = quickWindow.getSize();
    const x = Math.round(wa.x + (wa.width - w) / 2);
    const y = Math.round(wa.y + Math.max(48, Math.min(160, wa.height * 0.16)));
    quickWindow.setPosition(x, y, false);
  } catch {
    quickWindow.center();
  }
}

function showQuickCapture() {
  if (!quickWindow || quickWindow.isDestroyed()) return;
  if (!service) return;
  const reveal = () => {
    if (!quickWindow || quickWindow.isDestroyed()) return;
    positionQuickWindow();
    quickWindow.show();
    quickWindow.focus();
    quickWindow.webContents.focus();
    quickWindow.webContents.send('quick:shown');
  };
  if (quickWindow.webContents.isLoadingMainFrame()) {
    if (quickShownPending) return;
    quickShownPending = true;
    quickWindow.webContents.once('did-finish-load', () => {
      quickShownPending = false;
      reveal();
    });
  } else {
    reveal();
  }
}

function hideQuickCapture() {
  if (quickWindow && !quickWindow.isDestroyed() && quickWindow.isVisible()) quickWindow.hide();
}

function toggleQuickCapture() {
  if (!quickWindow || quickWindow.isDestroyed()) return;
  if (quickWindow.isVisible() && quickWindow.isFocused()) hideQuickCapture();
  else showQuickCapture();
}

/* ------------------------------------------------------------------ */
/* Shortcut, notifications, tray                                       */
/* ------------------------------------------------------------------ */

function applyQuickShortcut() {
  if (!service) return;
  quickShortcutDesired = service.getSettings().quick_capture_enabled;
  try {
    globalShortcut.unregister(QUICK_SHORTCUT);
  } catch {
    // ignore
  }
  quickShortcutRegistered = false;
  if (quickShortcutDesired) {
    try {
      quickShortcutRegistered = globalShortcut.register(QUICK_SHORTCUT, toggleQuickCapture);
    } catch {
      quickShortcutRegistered = false;
    }
  }
  service.quickShortcutAvailable = !quickShortcutDesired || quickShortcutRegistered;
}

function showNotification({ title, body, onClick = null, silent = false }) {
  try {
    if (!Notification.isSupported()) return null;
    const notification = new Notification({
      title,
      body,
      icon: assetPath('icon.png'),
      silent,
    });
    activeNotifications.add(notification);
    const cleanup = () => activeNotifications.delete(notification);
    notification.on('click', () => {
      cleanup();
      if (onClick) onClick();
      else showMainWindow();
    });
    notification.on('close', cleanup);
    notification.on('failed', cleanup);
    notification.show();
    return notification;
  } catch {
    return null;
  }
}

function formatClock(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function currentRemainingMs(t) {
  if (!t || t.phase === 'idle') return 0;
  if (t.run_state === 'running' && t.end_at) return Math.max(0, Date.parse(t.end_at) - Date.now());
  return Math.max(0, t.remaining_ms || 0);
}

function phaseLabel(t) {
  if (t.phase === 'focus') return t.run_state === 'paused' ? '专注已暂停' : '专注中';
  if (t.phase === 'short_break') return t.run_state === 'paused' ? '短休已暂停' : '短休中';
  if (t.phase === 'long_break') return t.run_state === 'paused' ? '长休已暂停' : '长休中';
  return '空闲';
}

function updateTrayTooltip() {
  if (!tray || tray.isDestroyed() || !service) return;
  const t = service.getTimer();
  if (t.phase === 'idle') {
    tray.setToolTip('时屿 · 今天');
    return;
  }
  const clock = formatClock(currentRemainingMs(t));
  if (t.phase === 'focus') {
    tray.setToolTip(`${phaseLabel(t)} · ${clock}${t.source_title ? ` · ${t.source_title}` : ''}`);
  } else {
    tray.setToolTip(`${phaseLabel(t)} · ${clock}`);
  }
}

function updateTrayMenu() {
  if (!tray || tray.isDestroyed() || !service) return;
  const t = service.getTimer();
  const active = t.phase !== 'idle';
  const iconName = active ? 'tray-active.png' : 'tray-idle.png';
  try {
    tray.setImage(nativeImage.createFromPath(assetPath(iconName)));
  } catch {
    // keep previous icon
  }

  const template = [{ label: '打开时屿', click: () => showMainWindow() }, { type: 'separator' }];
  if (t.phase === 'idle') {
    template.push({ label: '没有进行中的计时', enabled: false });
    if (t.break_pending && t.next_break_type) {
      const label = t.next_break_type === 'long' ? `开始长休（${t.next_break_minutes} 分钟）` : `开始短休（${t.next_break_minutes} 分钟）`;
      template.push({ label, click: () => startBreakFromTray(t.next_break_type) });
    }
  } else if (t.phase === 'focus') {
    template.push({ label: `${phaseLabel(t)} · ${t.source_title || '自由专注'}`, enabled: false });
    template.push({
      label: t.run_state === 'running' ? '暂停专注' : '继续专注',
      click: () => {
        try {
          if (service.getTimer().run_state === 'running') service.pauseTimer();
          else service.resumeTimer();
          broadcastChanged(true);
        } catch (err) {
          showErrorDialog(err.message);
        }
      },
    });
    template.push({ label: '进入专注视图', click: openFocusView });
    template.push({ label: '放弃本轮…', click: confirmAbandonFromTray });
  } else {
    template.push({ label: phaseLabel(t), enabled: false });
    template.push({
      label: t.run_state === 'running' ? '暂停休息' : '继续休息',
      click: () => {
        try {
          if (service.getTimer().run_state === 'running') service.pauseTimer();
          else service.resumeTimer();
          broadcastChanged(true);
        } catch (err) {
          showErrorDialog(err.message);
        }
      },
    });
    template.push({
      label: '跳过休息',
      click: () => {
        try {
          service.skipBreak();
          broadcastChanged(true);
        } catch (err) {
          showErrorDialog(err.message);
        }
      },
    });
    template.push({ label: '进入专注视图', click: openFocusView });
  }
  template.push({ type: 'separator' });
  template.push({ label: '快速收集', click: showQuickCapture });
  template.push({ label: '退出时屿', click: () => requestQuit() });

  tray.setContextMenu(Menu.buildFromTemplate(template));
  updateTrayTooltip();
}

function startBreakFromTray(type) {
  try {
    service.startBreak(type);
    broadcastChanged(true);
    showMainWindow({ tab: 'today' });
  } catch (err) {
    showErrorDialog(err.message);
  }
}

async function confirmAbandonFromTray() {
  const win = mainWindow && mainWindow.isVisible() ? mainWindow : undefined;
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning',
    title: APP_TITLE,
    message: '放弃本轮专注？',
    detail: '放弃后本轮不计入专注记录与统计。',
    buttons: ['继续专注', '放弃本轮'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  });
  if (response !== 1) return;
  try {
    service.abandonFocus();
    broadcastChanged(true);
  } catch (err) {
    showErrorDialog(err.message);
  }
}

function showErrorDialog(message) {
  const win = mainWindow && mainWindow.isVisible() ? mainWindow : undefined;
  dialog.showMessageBox(win, { type: 'error', title: APP_TITLE, message: message || '操作失败' }).catch(() => {});
}

async function requestQuit() {
  if (isQuitting) return;
  if (!service) {
    isQuitting = true;
    app.quit();
    return;
  }
  const t = service.timer;
  if (t.phase === 'focus') {
    const win = mainWindow && mainWindow.isVisible() ? mainWindow : undefined;
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning',
      title: APP_TITLE,
      message: '当前专注尚未结束，确定退出？',
      detail: '退出将中断本轮，且不计入专注记录与统计。',
      buttons: ['取消', '退出'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (response !== 1) return;
    try {
      service.abandonFocus();
    } catch {
      // ignore
    }
  } else if (t.phase === 'short_break' || t.phase === 'long_break') {
    try {
      service.skipBreak();
    } catch {
      // ignore
    }
  }
  isQuitting = true;
  saveWindowState();
  app.quit();
}

function createTray() {
  const icon = nativeImage.createFromPath(assetPath('tray-idle.png'));
  tray = new Tray(icon);
  tray.setToolTip('时屿 · 今天');
  tray.on('click', () => showMainWindow());
  tray.on('double-click', () => showMainWindow());
  updateTrayMenu();
}

/* ------------------------------------------------------------------ */
/* Timer completion & reminders                                        */
/* ------------------------------------------------------------------ */

function alertBase(snapshot) {
  return {
    id: ++alertSeq,
    sound_enabled: snapshot.settings.sound_enabled,
    sound_name: snapshot.settings.sound_name,
    theme: snapshot.settings.theme,
  };
}

function focusCompletedAlertPayload(snapshot) {
  const settlement = snapshot.settlement;
  if (!settlement) return null;
  const minutes = Math.max(1, Math.round(settlement.actual_seconds / 60));
  const info = settlement.habit_checkin;
  let note = '';
  if (info) {
    if (info.state === 'success') {
      note = `已为「${info.name}」完成今日打卡${info.streak ? `，已连续 ${info.streak} 天` : ''}。`;
    } else if (info.state === 'manual') {
      note = `「${info.name}」今日已手动打卡${info.streak ? `，已连续 ${info.streak} 天` : ''}。`;
    } else if (info.state === 'not_scheduled') {
      note = '今天不是该习惯的打卡日，专注时长已记录。';
    }
  }
  const long = settlement.suggested_break.type === 'long';
  return {
    ...alertBase(snapshot),
    kind: 'focus-completed',
    title: '专注完成',
    subtitle: `${settlement.title} · ${minutes} 分钟`,
    note,
    break_type: settlement.suggested_break.type,
    break_minutes: settlement.suggested_break.minutes,
    break_label: long ? '长休' : '短休',
    can_start_break: !!settlement.can_start_break,
    can_complete_task: !!settlement.can_complete_task,
    task_title: settlement.task ? settlement.task.title : '',
    rounds: snapshot.focus.today_rounds,
  };
}

function breakCompletedAlertPayload(phase, snapshot) {
  const long = phase === 'long_break';
  return {
    ...alertBase(snapshot),
    kind: 'break-completed',
    title: long ? '长休结束' : '短休结束',
    subtitle: long ? '一轮循环完成，准备好开始新的循环了吗？' : '休息结束，准备好继续下一轮了吗？',
    note: `今天已完成 ${snapshot.focus.today_rounds} 轮专注。`,
    rounds: snapshot.focus.today_rounds,
    break_type: long ? 'long' : 'short',
  };
}

function handleTimerEvents(events, snapshot, now) {
  const settings = snapshot.settings;
  for (const evt of events) {
    if (evt.kind === 'focus-completed') {
      const payload = focusCompletedAlertPayload(snapshot);
      const shown = settings.notifications_enabled && payload ? presentAlert(payload) : false;
      if (!shown && settings.sound_enabled) sendToMain('sound:play', { name: settings.sound_name, repeat: 3 });
    } else if (evt.kind === 'break-completed') {
      const payload = breakCompletedAlertPayload(evt.phase, snapshot);
      const shown = settings.notifications_enabled ? presentAlert(payload) : false;
      if (!shown && settings.sound_enabled) sendToMain('sound:play', { name: settings.sound_name, repeat: 3 });
    }
  }
}

function sendToMain(channel, payload) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.webContents.isLoading()) {
    mainWindow.webContents.once('did-finish-load', () => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
    });
  } else {
    mainWindow.webContents.send(channel, payload);
  }
}

function broadcastChanged(updateMenu = false) {
  if (!service) return;
  const snapshot = service.getSnapshot();
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('app:changed', snapshot);
  if (updateMenu) updateTrayMenu();
  else updateTrayTooltip();
}

function checkReminders() {
  if (!service) return;
  try {
    const now = new Date();
    const minTime = reminderFirstCheck ? reminderBootTime : null;
    reminderFirstCheck = false;
    const reminders = service.collectReminders(now, { minTime });
    if (!reminders.length) return;
    for (const r of reminders) {
      const suffix = r.streak > 0 ? `，已连续 ${r.streak} 天` : '';
      showNotification({
        title: '今日打卡提醒',
        body: `该给「${r.name}」打卡了${suffix}。`,
        silent: true,
        onClick: () => showMainWindow({ tab: 'habits', habitId: r.habit_id }),
      });
    }
  } catch {
    // reminders must never crash the ticker
  }
}

function startTickers() {
  tickInterval = setInterval(() => {
    if (!service) return;
    const now = new Date();
    let result;
    try {
      result = service.tick(now);
    } catch {
      return;
    }
    if (result.changed) {
      const snapshot = service.getSnapshot();
      handleTimerEvents(result.events, snapshot, now);
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('app:changed', snapshot);
      updateTrayMenu();
    } else {
      updateTrayTooltip();
    }
  }, 250);

  reminderInterval = setInterval(checkReminders, 15000);

  trayTooltipInterval = setInterval(() => {
    if (service) updateTrayTooltip();
  }, 1000);
}

/* ------------------------------------------------------------------ */
/* IPC                                                                 */
/* ------------------------------------------------------------------ */

function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    try {
      const data = await fn(event, ...args);
      return { ok: true, data: data === undefined ? null : data };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : '操作失败，请稍后重试。' };
    }
  });
}

function setupIpc() {
  handle('app:snapshot', () => service.getSnapshot());
  handle('app:open-data-folder', async () => {
    if (!service.dataPath) return false;
    await shell.openPath(path.dirname(service.dataPath));
    return true;
  });

  handle('tasks:create', (event, payload) => {
    service.createTask(payload || {});
    broadcastChanged();
    return true;
  });
  handle('tasks:update', (event, payload) => {
    const { id, ...patch } = payload || {};
    service.updateTask(id, patch);
    broadcastChanged();
    return true;
  });
  handle('tasks:setDone', (event, payload) => {
    service.setTaskDone(payload.id, !!payload.done);
    broadcastChanged();
    return true;
  });
  handle('tasks:delete', (event, payload) => {
    service.deleteTask(payload.id);
    broadcastChanged();
    return true;
  });
  handle('quick:add', (event, payload) => {
    service.quickAdd(payload && payload.title);
    broadcastChanged();
    hideQuickCapture();
    return true;
  });
  handle('quick:hide', () => {
    hideQuickCapture();
    return true;
  });

  handle('focus:start', (event, payload) => {
    hideAlert();
    service.startFocus(payload || {});
    broadcastChanged(true);
    return true;
  });
  handle('focus:history', (event, payload) => service.getFocusHistory(payload && payload.limit));
  handle('focus:pause', () => {
    service.pauseTimer();
    broadcastChanged(true);
    return true;
  });
  handle('focus:resume', () => {
    service.resumeTimer();
    broadcastChanged(true);
    return true;
  });
  handle('focus:abandon', () => {
    hideAlert();
    service.abandonFocus();
    broadcastChanged(true);
    return true;
  });
  handle('focus:startBreak', (event, payload) => {
    hideAlert();
    service.startBreak(payload && payload.type);
    broadcastChanged(true);
    return true;
  });
  handle('focus:skipBreak', () => {
    hideAlert();
    service.skipBreak();
    broadcastChanged(true);
    return true;
  });

  handle('settlement:dismiss', () => {
    hideAlert();
    service.dismissSettlement();
    broadcastChanged();
    return true;
  });
  handle('settlement:completeTask', () => {
    hideAlert();
    service.completeTaskFromSettlement();
    broadcastChanged();
    return true;
  });

  handle('alert:current', () => currentAlert);
  handle('alert:close', () => {
    hideAlert();
    return true;
  });
  handle('alert:open-main', (event, payload) => {
    hideAlert();
    showMainWindow(payload || {});
    return true;
  });

  handle('habits:create', (event, payload) => {
    service.createHabit(payload || {});
    broadcastChanged();
    return true;
  });
  handle('habits:update', (event, payload) => {
    const { id, ...input } = payload || {};
    service.updateHabit(id, input);
    broadcastChanged();
    return true;
  });
  handle('habits:archive', (event, payload) => {
    service.archiveHabit(payload.id);
    broadcastChanged();
    return true;
  });
  handle('habits:unarchive', (event, payload) => {
    service.unarchiveHabit(payload.id);
    broadcastChanged();
    return true;
  });
  handle('habits:delete', (event, payload) => {
    service.deleteHabit(payload.id);
    broadcastChanged();
    return true;
  });
  handle('habits:checkin', (event, payload) => {
    service.checkInHabit(payload.id);
    broadcastChanged();
    return true;
  });
  handle('habits:uncheck', (event, payload) => {
    service.uncheckHabit(payload.id);
    broadcastChanged();
    return true;
  });
  handle('habits:detail', (event, payload) => service.getHabitDetail(payload.id, payload.month || null));

  handle('settings:update', (event, patch) => {
    const next = service.updateSettings(patch || {});
    if (patch && Object.prototype.hasOwnProperty.call(patch, 'quick_capture_enabled')) {
      applyQuickShortcut();
    }
    broadcastChanged();
    return next;
  });
  handle('settings:export', async () => {
    const data = service.buildExport();
    const now = new Date();
    const stamp = `${localDateOf(now).replace(/-/g, '')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
    const win = mainWindow && mainWindow.isVisible() ? mainWindow : undefined;
    const result = await dialog.showSaveDialog(win, {
      title: '导出时屿备份',
      defaultPath: path.join(app.getPath('documents'), `shiyu-backup-${stamp}.json`),
      filters: [{ name: 'JSON 备份', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    fs.writeFileSync(result.filePath, JSON.stringify(data, null, 2), 'utf8');
    return { canceled: false, path: result.filePath };
  });
  handle('settings:reset', () => {
    hideAlert();
    service.resetAll();
    applyQuickShortcut();
    broadcastChanged(true);
    return true;
  });
}

/* ------------------------------------------------------------------ */
/* App lifecycle                                                       */
/* ------------------------------------------------------------------ */

if (gotLock) {
  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    const dbPath = path.join(app.getPath('userData'), 'shiyu.db');
    service = new ShiyuService({
      dbPath,
      appVersion: app.getVersion(),
      dataPath: dbPath,
    });
    reminderBootTime = `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`;
    createMainWindow();
    createQuickWindow();
    setupIpc();
    createTray();
    applyQuickShortcut();
    startTickers();
    setTimeout(checkReminders, 1500);
  });

  app.on('before-quit', (event) => {
    if (isQuitting) return;
    if (service && service.timer.phase !== 'idle') {
      event.preventDefault();
      requestQuit();
      return;
    }
    isQuitting = true;
    saveWindowState();
  });

  app.on('window-all-closed', () => {
    // 托盘常驻：所有窗口隐藏或关闭时不退出应用
  });

  app.on('will-quit', () => {
    clearInterval(tickInterval);
    clearInterval(reminderInterval);
    clearInterval(trayTooltipInterval);
    clearTimeout(windowStateSaveTimer);
    clearTimeout(alertHideTimer);
    try {
      globalShortcut.unregisterAll();
    } catch {
      // ignore
    }
    if (service) {
      try {
        service.close();
      } catch {
        // ignore
      }
    }
  });
}
