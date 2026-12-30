import type { AlertPayload, FocusHistory, HabitDetail, HabitInput, Snapshot, Tab, TaskInput } from './types';

export interface ShiyuApi {
  app: {
    snapshot: () => Promise<Snapshot>;
    openDataFolder: () => Promise<boolean>;
  };
  tasks: {
    create: (payload: TaskInput) => Promise<boolean>;
    update: (id: string, patch: Partial<TaskInput>) => Promise<boolean>;
    setDone: (id: string, done: boolean) => Promise<boolean>;
    remove: (id: string) => Promise<boolean>;
  };
  quick: {
    add: (title: string) => Promise<boolean>;
    hide: () => Promise<boolean>;
  };
  focus: {
    start: (payload: { sourceType: 'task' | 'habit' | 'free'; sourceId?: string | null }) => Promise<boolean>;
    pause: () => Promise<boolean>;
    resume: () => Promise<boolean>;
    abandon: () => Promise<boolean>;
    startBreak: (type: 'short' | 'long') => Promise<boolean>;
    skipBreak: () => Promise<boolean>;
    history: (limit?: number) => Promise<FocusHistory>;
  };
  alert: {
    current: () => Promise<AlertPayload | null>;
    close: () => Promise<boolean>;
    openMain: (payload?: { tab?: Tab; focusView?: boolean }) => Promise<boolean>;
  };
  settlement: {
    dismiss: () => Promise<boolean>;
    completeTask: () => Promise<boolean>;
  };
  habits: {
    create: (input: HabitInput) => Promise<boolean>;
    update: (id: string, input: HabitInput) => Promise<boolean>;
    archive: (id: string) => Promise<boolean>;
    unarchive: (id: string) => Promise<boolean>;
    remove: (id: string) => Promise<boolean>;
    checkin: (id: string) => Promise<boolean>;
    uncheck: (id: string) => Promise<boolean>;
    detail: (id: string, month?: string | null) => Promise<HabitDetail>;
  };
  settings: {
    update: (patch: Record<string, unknown>) => Promise<unknown>;
    exportBackup: () => Promise<{ canceled: boolean; path?: string }>;
    resetAll: () => Promise<boolean>;
  };
  events: {
    onChanged: (cb: (snapshot: Snapshot) => void) => () => void;
    onSound: (cb: (payload: { name: string; repeat?: number }) => void) => () => void;
    onNavigate: (cb: (payload: { tab?: Tab; habitId?: string; focusView?: boolean }) => void) => () => void;
    onQuickShown: (cb: () => void) => () => void;
    onAlertShow: (cb: (payload: AlertPayload) => void) => () => void;
  };
}

declare global {
  interface Window {
    shiyu: ShiyuApi;
  }
}

export const api: ShiyuApi = window.shiyu;
