import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { getSettings, subscribeSettings } from './settings';

/** Short game sound effects. Players are created lazily and reused; every call fails silently. */
const sources = {
  pour: require('../assets/sounds/pour.mp3'),
  plop: require('../assets/sounds/plop.wav'),
  chime: require('../assets/sounds/chime.wav'),
};

type Sfx = keyof typeof sources;
type Levels = { volume?: number; rate?: number };

const players: Partial<Record<Sfx, AudioPlayer>> = {};
const ramps: Partial<Record<Sfx, ReturnType<typeof setInterval>>> = {};
// `playbackRate` is read-only on native players (assigning it throws), and `setPlaybackRate` applies
// asynchronously, so the last requested rate is tracked here for ramps to start from.
const rates: Partial<Record<Sfx, number>> = {};
// Sounds asked to play before their file finished loading; they start as soon as it has.
const pending = new Set<Sfx>();

function setRate(name: Sfx, p: AudioPlayer, rate: number) {
  rates[name] = rate;
  p.setPlaybackRate(rate);
}
let modeSet = false;

function player(name: Sfx) {
  if (!modeSet) {
    modeSet = true;
    // Sound effects respect the silent switch and never interrupt the player's own music.
    setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
  }
  if (!players[name]) {
    const p = createAudioPlayer(sources[name]);
    // A changed rate should shift the pitch too, like a real vessel's note rising as it fills.
    p.shouldCorrectPitch = false;
    p.addListener('playbackStatusUpdate', (status) => {
      if (status.isLoaded && pending.delete(name)) {
        try {
          p.play();
        } catch {}
      }
    });
    players[name] = p;
  }
  return players[name];
}

// Turning sound off silences anything already playing (e.g. a long pour).
subscribeSettings(() => {
  if (!getSettings().sound) (Object.keys(players) as Sfx[]).forEach((name) => stopSfx(name));
});

/**
 * Creates every player up front. Files load asynchronously, so a sound first created on demand
 * misses its first play; call this when the game screen opens.
 */
export function preloadSfx() {
  try {
    (Object.keys(sources) as Sfx[]).forEach((name) => player(name));
  } catch {}
}

export function playSfx(name: Sfx, { volume = 1, rate = 1 }: Levels = {}) {
  if (!getSettings().sound) return;
  try {
    clearInterval(ramps[name]);
    const p = player(name);
    try {
      p.volume = volume;
      setRate(name, p, rate);
    } catch {}
    if (!p.isLoaded) {
      pending.add(name);
      return;
    }
    p.seekTo(0).catch(() => {});
    p.play();
  } catch {}
}

/** Glides a playing sound's volume and/or rate to new values over `ms`, then calls `onDone`. */
export function rampSfx(name: Sfx, to: Levels, ms: number, onDone?: () => void) {
  const p = players[name];
  if (!p) return;
  clearInterval(ramps[name]);
  const fromVolume = p.volume;
  const fromRate = rates[name] ?? 1;
  const steps = Math.max(1, Math.round(ms / 30));
  let i = 0;
  ramps[name] = setInterval(() => {
    i += 1;
    const k = i / steps;
    try {
      if (to.volume !== undefined) p.volume = fromVolume + (to.volume - fromVolume) * k;
      if (to.rate !== undefined) setRate(name, p, fromRate + (to.rate - fromRate) * k);
    } catch {}
    if (i >= steps) {
      clearInterval(ramps[name]);
      onDone?.();
    }
  }, ms / steps);
}

/** Stops a sound, fading it out over `fadeMs` so a cut-off loop never clicks. */
export function stopSfx(name: Sfx, fadeMs = 0) {
  const p = players[name];
  if (!p) return;
  pending.delete(name);
  const stop = () => {
    try {
      p.pause();
      p.seekTo(0).catch(() => {});
    } catch {}
  };
  clearInterval(ramps[name]);
  if (fadeMs <= 0) return stop();
  rampSfx(name, { volume: 0 }, fadeMs, stop);
}
