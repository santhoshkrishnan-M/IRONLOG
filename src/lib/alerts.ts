// Device feedback for the rest timer and PRs: sound, vibration, notifications and wake lock.
// Every API is feature-detected; unsupported browsers simply skip that channel.

let audioCtx: AudioContext | null = null;

function ctx(): AudioContext | null {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx ??= new Ctor();
    if (audioCtx.state === 'suspended') void audioCtx.resume();
    return audioCtx;
  } catch {
    return null;
  }
}

/** Must be called from a user gesture once so later beeps are allowed on iOS/Safari. */
export function unlockAudio() {
  ctx();
}

export function beep(volume = 0.6, pattern: number[] = [880, 0, 880, 0, 1320]) {
  const c = ctx();
  if (!c || volume <= 0) return;
  let t = c.currentTime;
  for (const freq of pattern) {
    if (freq > 0) {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.001, volume * 0.4), t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      osc.connect(gain).connect(c.destination);
      osc.start(t);
      osc.stop(t + 0.15);
    }
    t += 0.16;
  }
}

export function vibrate(pattern: number | number[] = [200, 100, 200]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* unsupported */
  }
}

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!notificationsSupported()) return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission;
  return Notification.requestPermission();
}

/** Shows a local notification, via the service worker when available (required on Android). */
export async function notify(title: string, body: string) {
  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, { body, icon: './icons/icon-192.png', tag: 'ironlog-rest', badge: './icons/icon-192.png' });
    else new Notification(title, { body, tag: 'ironlog-rest' });
  } catch {
    /* ignore notification failures */
  }
}

let wakeLock: WakeLockSentinel | null = null;

export async function acquireWakeLock() {
  try {
    if (!('wakeLock' in navigator) || wakeLock) return;
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => {
      wakeLock = null;
    });
  } catch {
    wakeLock = null;
  }
}

export async function releaseWakeLock() {
  try {
    await wakeLock?.release();
  } catch {
    /* ignore */
  }
  wakeLock = null;
}
