import type { CSSProperties } from 'react';
import { clampNumber, cx } from '../utils';

interface TimerRingProps {
  remainingMs: number;
  totalMs: number;
  display: string;
  variant?: 'focus' | 'break' | 'idle';
  paused?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'none';
  onLight?: boolean;
  subLabel?: string;
  progressOverride?: number;
}

export function TimerRing({
  remainingMs,
  totalMs,
  display,
  variant = 'focus',
  paused = false,
  size = 'sm',
  onLight = false,
  subLabel,
  progressOverride,
}: TimerRingProps) {
  const raw = progressOverride !== undefined ? progressOverride : totalMs > 0 ? remainingMs / totalMs : 0;
  const progress = clampNumber(raw, 0, 1);
  const style = {
    '--progress': (progress * 100).toFixed(2),
  } as CSSProperties;
  return (
    <div
      className={cx(
        'timer-ring',
        size === 'sm' && 'ring-sm',
        size === 'md' && 'ring-md',
        size === 'lg' && 'ring-lg',
        variant === 'break' && 'is-break',
        paused && 'is-paused',
        onLight && 'on-light'
      )}
      style={style}
    >
      <div className="timer-ring-inner">
        <span className="timer-clock">{display}</span>
        {subLabel && <span className="ring-sub-label">{subLabel}</span>}
      </div>
    </div>
  );
}
