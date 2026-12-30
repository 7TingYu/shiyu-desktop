'use strict';

const { contextBridge, ipcRenderer } = require('electron');

async function invoke(channel, payload) {
  const result = await ipcRenderer.invoke(channel, payload);
  if (!result || !result.ok) {
    throw new Error((result && result.error) || '操作失败，请稍后重试。');
  }
  return result.data;
}

function subscribe(channel, callback) {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('shiyu', {
  app: {
    snapshot: () => invoke('app:snapshot'),
    openDataFolder: () => invoke('app:open-data-folder'),
  },
  tasks: {
    create: (payload) => invoke('tasks:create', payload),
    update: (id, patch) => invoke('tasks:update', { ...patch, id }),
    setDone: (id, done) => invoke('tasks:setDone', { id, done }),
    remove: (id) => invoke('tasks:delete', { id }),
  },
  quick: {
    add: (title) => invoke('quick:add', { title }),
    hide: () => invoke('quick:hide'),
  },
  focus: {
    start: (payload) => invoke('focus:start', payload),
    pause: () => invoke('focus:pause'),
    resume: () => invoke('focus:resume'),
    abandon: () => invoke('focus:abandon'),
    startBreak: (type) => invoke('focus:startBreak', { type }),
    skipBreak: () => invoke('focus:skipBreak'),
    history: (limit = 100) => invoke('focus:history', { limit }),
  },
  alert: {
    current: () => invoke('alert:current'),
    close: () => invoke('alert:close'),
    openMain: (payload) => invoke('alert:open-main', payload || {}),
  },
  settlement: {
    dismiss: () => invoke('settlement:dismiss'),
    completeTask: () => invoke('settlement:completeTask'),
  },
  habits: {
    create: (input) => invoke('habits:create', input),
    update: (id, input) => invoke('habits:update', { ...input, id }),
    archive: (id) => invoke('habits:archive', { id }),
    unarchive: (id) => invoke('habits:unarchive', { id }),
    remove: (id) => invoke('habits:delete', { id }),
    checkin: (id) => invoke('habits:checkin', { id }),
    uncheck: (id) => invoke('habits:uncheck', { id }),
    detail: (id, month = null) => invoke('habits:detail', { id, month }),
  },
  settings: {
    update: (patch) => invoke('settings:update', patch),
    exportBackup: () => invoke('settings:export'),
    resetAll: () => invoke('settings:reset'),
  },
  events: {
    onChanged: (cb) => subscribe('app:changed', cb),
    onSound: (cb) => subscribe('sound:play', cb),
    onNavigate: (cb) => subscribe('app:navigate', cb),
    onQuickShown: (cb) => subscribe('quick:shown', cb),
    onAlertShow: (cb) => subscribe('alert:show', cb),
  },
});
