export interface VoiceProfile {
  /** Normalized 16-band log-spectral signature representing timbre & formant balance */
  spectralSignature: number[];
  /** Estimated dominant spectral centroid (Hz approx) */
  centroidHz: number;
  /** Warmth/pitch ratio: low vocal bands (85-320Hz) vs mid bands (320-2400Hz) */
  lowMidRatio?: number;
  /** Number of calibration samples recorded */
  sampleCount: number;
  ownerName?: string;
  createdAt: string;
}

export interface SpectralFrame {
  bands: number[];
  centroidHz: number;
  lowMidRatio: number;
  energy: number;
}

const PROFILE_STORAGE_KEY = 'aura_voice_profile_v1';
const LOCK_ENABLED_KEY = 'aura_voice_lock_enabled_v1';

export const VOICE_BAND_COUNT = 16;
export const WAKE_MATCH_THRESHOLD = 0.78;
export const LIVE_GUARD_THRESHOLD = 0.71;

export function getStoredVoiceProfile(): VoiceProfile | null {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<VoiceProfile>;
    if (
      Array.isArray(parsed.spectralSignature) &&
      parsed.spectralSignature.length === VOICE_BAND_COUNT &&
      typeof parsed.centroidHz === 'number'
    ) {
      return parsed as VoiceProfile;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveVoiceProfile(profile: VoiceProfile): void {
  localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
}

export function clearVoiceProfile(): void {
  localStorage.removeItem(PROFILE_STORAGE_KEY);
  localStorage.removeItem(LOCK_ENABLED_KEY);
}

export function getVoiceLockEnabled(): boolean {
  try {
    return localStorage.getItem(LOCK_ENABLED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setVoiceLockEnabled(enabled: boolean): void {
  localStorage.setItem(LOCK_ENABLED_KEY, enabled ? 'true' : 'false');
}

/**
 * Extracts a 16-band normalized voice spectrum vector (85Hz - 3600Hz)
 * plus spectral centroid and low/mid vocal ratio from an AnalyserNode byte array.
 */
export function extractSpectralFrame(
  frequencyBytes: Uint8Array,
  sampleRate: number,
  fftSize: number,
): SpectralFrame {
  const binHz = sampleRate / fftSize;
  const minHz = 85;
  const maxHz = 3600;
  const logMin = Math.log(minHz);
  const logMax = Math.log(maxHz);

  const bands = new Array<number>(VOICE_BAND_COUNT).fill(0);
  const counts = new Array<number>(VOICE_BAND_COUNT).fill(0);

  let weightedHzSum = 0;
  let magSum = 0;
  let lowSum = 0;
  let midSum = 0;

  for (let i = 1; i < frequencyBytes.length; i += 1) {
    const hz = i * binHz;
    if (hz < minHz || hz > maxHz) continue;
    const mag = frequencyBytes[i] / 255;
    weightedHzSum += hz * mag;
    magSum += mag;

    if (hz <= 320) {
      lowSum += mag;
    } else if (hz <= 2400) {
      midSum += mag;
    }

    const norm = (Math.log(hz) - logMin) / (logMax - logMin);
    const bandIdx = Math.min(
      VOICE_BAND_COUNT - 1,
      Math.max(0, Math.floor(norm * VOICE_BAND_COUNT)),
    );
    bands[bandIdx] += mag;
    counts[bandIdx] += 1;
  }

  for (let b = 0; b < VOICE_BAND_COUNT; b += 1) {
    if (counts[b] > 0) bands[b] /= counts[b];
  }

  const normVec = normalizeVector(bands);
  const centroidHz = magSum > 0 ? weightedHzSum / magSum : 0;
  const lowMidRatio = midSum > 1e-4 ? Math.min(3, lowSum / midSum) : 0;
  const energy = magSum / Math.max(1, frequencyBytes.length * 0.25);

  return {bands: normVec, centroidHz, lowMidRatio, energy};
}

export function normalizeVector(vec: number[]): number[] {
  let sq = 0;
  for (let i = 0; i < vec.length; i += 1) {
    sq += vec[i] * vec[i];
  }
  const mag = Math.sqrt(sq);
  if (mag < 1e-6) return vec.map(() => 0);
  return vec.map((v) => v / mag);
}

export function averageProfiles(
  frames: Array<{bands: number[]; centroidHz: number; lowMidRatio?: number}>,
): VoiceProfile {
  const sum = new Array<number>(VOICE_BAND_COUNT).fill(0);
  let centroidSum = 0;
  let ratioSum = 0;
  let ratioCount = 0;

  for (const frame of frames) {
    for (let i = 0; i < VOICE_BAND_COUNT; i += 1) {
      sum[i] += frame.bands[i] ?? 0;
    }
    centroidSum += frame.centroidHz;
    if (typeof frame.lowMidRatio === 'number') {
      ratioSum += frame.lowMidRatio;
      ratioCount += 1;
    }
  }

  const avg = normalizeVector(sum);
  return {
    spectralSignature: avg,
    centroidHz: frames.length > 0 ? centroidSum / frames.length : 450,
    lowMidRatio: ratioCount > 0 ? ratioSum / ratioCount : undefined,
    sampleCount: frames.length,
    ownerName: 'Antonio',
    createdAt: new Date().toISOString(),
  };
}

/**
 * Returns similarity score in [0, 1] comparing a spoken audio frame window against enrolled profile.
 */
export function compareVoiceToProfile(
  liveFrames: Array<{bands: number[]; centroidHz: number; lowMidRatio?: number}>,
  enrolled: VoiceProfile,
): number {
  if (liveFrames.length === 0) return 0;
  const current = averageProfiles(liveFrames);

  let dot = 0;
  for (let i = 0; i < VOICE_BAND_COUNT; i += 1) {
    dot +=
      (current.spectralSignature[i] ?? 0) *
      (enrolled.spectralSignature[i] ?? 0);
  }
  const cosineSim = Math.max(0, Math.min(1, dot));

  const centroidDiffRatio =
    Math.abs(current.centroidHz - enrolled.centroidHz) /
    Math.max(180, enrolled.centroidHz);
  const centroidScore = Math.max(0, 1 - centroidDiffRatio * 0.85);

  if (
    typeof current.lowMidRatio === 'number' &&
    typeof enrolled.lowMidRatio === 'number'
  ) {
    const ratioDiff =
      Math.abs(current.lowMidRatio - enrolled.lowMidRatio) /
      Math.max(0.25, enrolled.lowMidRatio);
    const ratioScore = Math.max(0, 1 - ratioDiff * 0.65);
    return cosineSim * 0.64 + centroidScore * 0.2 + ratioScore * 0.16;
  }

  return cosineSim * 0.74 + centroidScore * 0.26;
}
