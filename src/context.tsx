import { createContext, useContext } from 'react';
import type { HabitView, SmartList, Snapshot, Tab, TaskInput, TaskView } from './types';

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export interface ToastMessage {
  id: number;
  message: string;
  tone: 'default' | 'success' | 'error';
}

export interface TaskModalRequest {
  task?: TaskView;
  defaults?: Partial<TaskInput>;
}

export interface AppContextValue {
  snapshot: Snapshot;
  now: number;
  tab: Tab;
  smartList: SmartList;
  habitDetailId: string | null;
  focusViewOpen: boolean;
  setTab: (tab: Tab) => void;
  setSmartList: (list: SmartList) => void;
  setHabitDetailId: (id: string | null) => void;
  openFocusView: () => void;
  closeFocusView: () => void;
  openTaskModal: (req?: TaskModalRequest) => void;
  openHabitModal: (habit?: HabitView | null) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  toast: (message: string, tone?: ToastMessage['tone']) => void;
  run: <T>(fn: () => Promise<T>, opts?: { successMessage?: string }) => Promise<T | undefined>;
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('AppContext is not available');
  return value;
}
