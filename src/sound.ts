let ctx: AudioContext | null = null;

function getContext(): AudioContext | null {
  try {
    if (!ctx) ctx = new AudioContext();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

function note(
  context: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType,
  peak: number
) {
  const now = context.currentTime + startOffset;
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peak, now + Math.min(0.03, duration * 0.2));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(context.destination);
  osc.start(now);
  osc.stop(now + duration + 0.03);
}

/** 内置三种轻量提示音，全部由 Web Audio 实时合成，不加载音频文件。 */
export function playTone(name: string) {
  const context = getContext();
  if (!context) return;
  try {
    if (name === 'wood') {
      note(context, 320, 0, 0.1, 'triangle', 0.24);
      note(context, 580, 0.11, 0.18, 'sine', 0.18);
      note(context, 580, 0.32, 0.24, 'sine', 0.13);
    } else if (name === 'chime') {
      note(context, 523.25, 0, 1.15, 'sine', 0.18);
      note(context, 659.25, 0.12, 1.3, 'sine', 0.15);
      note(context, 783.99, 0.24, 1.35, 'triangle', 0.1);
    } else {
      note(context, 880, 0, 0.75, 'sine', 0.24);
      note(context, 1318.5, 0.11, 0.55, 'sine', 0.17);
      note(context, 880, 0.44, 0.6, 'sine', 0.14);
    }
  } catch {
    // 音频播放失败不影响计时与提示
  }
}

let alarmTimers: number[] = [];

/** 时间到提醒：重复播放提示音，比单次提示更醒目；再次调用会重置之前的播放序列。 */
export function playAlarm(name: string, times = 3) {
  for (const timer of alarmTimers) window.clearTimeout(timer);
  alarmTimers = [];
  const count = Math.max(1, Math.min(6, times));
  for (let index = 0; index < count; index += 1) {
    if (index === 0) {
      playTone(name);
    } else {
      alarmTimers.push(
        window.setTimeout(() => {
          playTone(name);
        }, index * 1250)
      );
    }
  }
}
