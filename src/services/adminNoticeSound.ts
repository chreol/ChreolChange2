export type AdminNoticeKind = 'order' | 'message' | 'client' | 'receipt' | 'loyalty';

const NOTICE_TONES: Record<AdminNoticeKind, number[]> = {
  order: [523, 659, 784],
  message: [392, 523, 392],
  client: [440, 554],
  receipt: [587, 740],
  loyalty: [698, 880, 698],
};

let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  audioContext ??= new Ctor();
  return audioContext;
}

export function unlockAdminNoticeAudio(): void {
  const ctx = getAudioContext();
  if (ctx?.state === 'suspended') void ctx.resume();
}

function playTone(ctx: AudioContext, frequency: number, startAt: number, duration: number): void {
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(frequency, startAt);
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(0.08, startAt + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  oscillator.connect(gain);
  gain.connect(ctx.destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + duration + 0.02);
}

export async function playAdminNoticeSounds(kinds: AdminNoticeKind[]): Promise<void> {
  if (kinds.length === 0) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return;
    }
  }
  let cursor = ctx.currentTime + 0.02;
  for (const kind of kinds) {
    for (const frequency of NOTICE_TONES[kind]) {
      playTone(ctx, frequency, cursor, 0.12);
      cursor += 0.14;
    }
    cursor += 0.08;
  }
}
