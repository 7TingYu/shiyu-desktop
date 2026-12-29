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
      note(context, 300, 0, 0.09, 'triangle', 0.1);
      note(context, 540, 0.1, 0.16, 'sine', 0.075);
      note(context, 540, 0.28, 0.2, 'sine', 0.05);
    } else if (name === 'chime') {
      note(context, 523.25, 0, 1.1, 'sine', 0.075);
      note(context, 659.25, 0.12, 1.25, 'sine', 0.06);
      note(context, 783.99, 0.24, 1.3, 'triangle', 0.03);
    } else {
      note(context, 880, 0, 0.7, 'sine', 0.085);
      note(context, 1318.5, 0.1, 0.5, 'sine', 0.05);
      note(context, 880, 0.42, 0.55, 'sine', 0.045);
    }
  } catch {
    // 音频播放失败不影响计时与提示
  }
}
