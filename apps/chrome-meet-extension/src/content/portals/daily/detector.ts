/**
 * Daily.co / Cal.com Video portal — pure speaking detector.
 *
 * Primary signal: per-tile `div.volume` inline `transform: scaleY(<level>)` (continuous
 * float audio meter; observed 0 when muted, ~0.0002-0.0003 when quiet, 0.08-0.18+ when
 * speaking). Supports overlapping remote speakers and drops promptly on silence.
 *
 * Fallback signal: `div.activeBorder` presence inside `div.tile > div.content` when no
 * `.volume` elements exist in the call DOM (guards against Daily layout/markup shifts).
 */

export const VOLUME_THRESHOLD = 0.02;
export const DAILY_HANGOVER_MS = 500;
/** Cap an un-updated high volume sample so a removed/frozen tile cannot pin a speaker forever. */
export const DAILY_HELD_MAX_MS = 1_500;

const SCALE_Y_RE = /scaleY\(\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*\)/i;

export type VolumeSample = {
  participantId: string;
  level: number;
  at: number;
};

type VolumeState = {
  level: number;
  lastSampleAt: number;
  activeUntil: number;
};

export type DailyDetector = {
  onVolume: (sample: VolumeSample) => void;
  setActiveBorders: (participantIds: Iterable<string>) => void;
  speaking: (now: number, opts?: { hasVolumeMeters?: boolean }) => Set<string>;
};

export function parseScaleY(transform: string | null | undefined): number | null {
  if (!transform) return null;
  const match = transform.match(SCALE_Y_RE);
  if (!match) return null;
  const value = Number.parseFloat(match[1]);
  return Number.isFinite(value) ? value : null;
}

export function createDailyDetector(): DailyDetector {
  const volumes = new Map<string, VolumeState>();
  let activeBorders = new Set<string>();

  return {
    onVolume(sample) {
      let state = volumes.get(sample.participantId);
      if (!state) {
        state = { level: 0, lastSampleAt: sample.at, activeUntil: 0 };
        volumes.set(sample.participantId, state);
      }
      state.level = sample.level;
      state.lastSampleAt = sample.at;
      if (sample.level >= VOLUME_THRESHOLD) {
        state.activeUntil = Math.max(state.activeUntil, sample.at + DAILY_HANGOVER_MS);
      }
    },

    setActiveBorders(participantIds) {
      activeBorders = new Set(participantIds);
    },

    speaking(now, opts) {
      const useVolume = opts?.hasVolumeMeters ?? volumes.size > 0;
      if (!useVolume) {
        return new Set(activeBorders);
      }
      const speaking = new Set<string>();
      for (const [participantId, state] of volumes) {
        const freshHigh =
          state.level >= VOLUME_THRESHOLD && now - state.lastSampleAt <= DAILY_HELD_MAX_MS;
        if (freshHigh) {
          state.activeUntil = Math.max(state.activeUntil, now + DAILY_HANGOVER_MS);
          speaking.add(participantId);
        } else if (state.activeUntil > 0 && now <= state.activeUntil) {
          speaking.add(participantId);
        }
      }
      return speaking;
    },
  };
}
