import React, {useCallback, useEffect, useRef, useState} from 'react';

/**
 * Properties for the BackgroundMusic component.
 */
export interface BackgroundMusicProps {
  /** Tracks to shuffle through continuously. */
  readonly playlist: readonly string[];
  /** Whether playback is currently active. */
  readonly isPlaying: boolean;
  /** Whether the audio output is muted. Defaults to false. */
  readonly isMuted?: boolean;
  /** Master volume level between 0.0 (silent) and 1.0 (full). Defaults to 0.15. */
  readonly volume?: number;
  /** Increment to skip to the next track. */
  readonly skipRequest?: number;
  /** Called whenever the active track changes. */
  readonly onTrackChange?: (trackUrl: string) => void;
}

/**
 * Detected start and end sample indices of audible sound within an audio track,
 * aligned to zero-crossings to eliminate DC offset transients.
 */
export interface AudioBoundaries {
  /** First non-silent audio sample index. */
  readonly startSample: number;
  /** Last non-silent audio sample index. */
  readonly endSample: number;
}

/**
 * Result of seamless loop synthesis containing the synthesized AudioBuffer and
 * the sample-accurate loop turnaround time boundaries in seconds.
 */
export interface SeamlessLoopResult {
  /** Synthesized audio buffer containing clean intro/body and seamless tail crossfade. */
  readonly buffer: AudioBuffer;
  /** Loop start offset in seconds where the loop returns after turnaround. */
  readonly loopStartSec: number;
  /** Loop end offset in seconds where playback turnaround occurs. */
  readonly loopEndSec: number;
}

// Audio configuration constants
const DEFAULT_VOLUME = 0.15;
const SILENCE_THRESHOLD_AMPLITUDE = 0.003; // ~ -50 dBFS
const SAFETY_MARGIN_SEC = 0.002; // 2ms pre-roll safety margin
const DEFAULT_CROSSFADE_SEC = 0.6; // 600ms equal-power crossfade for seamless loop seam
const MAX_END_SCAN_SEC = 8.0; // Scan up to 8s of trailing audio for dead air / decay
const MIN_SAMPLES = 128; // Minimum sample block size for Web Audio processing

/**
 * Scans all channels of an AudioBuffer to detect audio boundaries in integer sample counts,
 * trimming leading MP3 encoder priming silence and trailing padding / dead air.
 * Aligns boundaries to zero-crossings to eliminate DC offset click transients.
 */
export function scanAudioBoundaries(buffer: AudioBuffer): AudioBoundaries {
  const sampleRate = buffer.sampleRate;
  const numChannels = buffer.numberOfChannels;
  const totalSamples = buffer.length;
  if (totalSamples === 0) {
    return {startSample: 0, endSample: 0};
  }

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  // 1. Scan start: examine up to 1 second of audio for priming silence
  let startIndex = 0;
  const maxStartScan = Math.min(totalSamples, sampleRate);
  for (let i = 0; i < maxStartScan; i++) {
    let peak = 0;
    for (let c = 0; c < numChannels; c++) {
      const sampleAmplitude = Math.abs(channels[c][i]);
      if (sampleAmplitude > peak) peak = sampleAmplitude;
    }
    if (peak > SILENCE_THRESHOLD_AMPLITUDE) {
      const marginSamples = Math.floor(sampleRate * SAFETY_MARGIN_SEC);
      let targetIndex = Math.max(0, i - marginSamples);
      while (targetIndex > 0 && targetIndex > i - marginSamples - 256) {
        if (channels[0][targetIndex] >= 0 && channels[0][targetIndex - 1] < 0) {
          break;
        }
        targetIndex--;
      }
      startIndex = targetIndex;
      break;
    }
  }

  // 2. Scan end: examine trailing audio (up to MAX_END_SCAN_SEC or 50% of track) for dead air
  let endIndex = totalSamples;
  const maxEndScanSamples = Math.min(
    Math.floor(totalSamples * 0.5),
    Math.floor(sampleRate * MAX_END_SCAN_SEC),
  );
  const minEndScan = Math.max(0, totalSamples - maxEndScanSamples);
  for (let i = totalSamples - 1; i >= minEndScan; i--) {
    let peak = 0;
    for (let c = 0; c < numChannels; c++) {
      const sampleAmplitude = Math.abs(channels[c][i]);
      if (sampleAmplitude > peak) peak = sampleAmplitude;
    }
    if (peak > SILENCE_THRESHOLD_AMPLITUDE) {
      const marginSamples = Math.floor(sampleRate * SAFETY_MARGIN_SEC);
      let targetIndex = Math.min(totalSamples, i + 1 + marginSamples);
      while (
        targetIndex < totalSamples &&
        targetIndex < i + marginSamples + 256
      ) {
        if (channels[0][targetIndex] >= 0 && channels[0][targetIndex - 1] < 0) {
          break;
        }
        targetIndex++;
      }
      endIndex = targetIndex;
      break;
    }
  }

  return {
    startSample: startIndex,
    endSample: Math.max(startIndex + MIN_SAMPLES, endIndex),
  };
}

/**
 * Synthesizes an equal-power seamless looped AudioBuffer by crossfading the
 * release/decay tail into the beginning of the track.
 *
 * Buffer layout:
 * - [0 .. trimmedLength - crossfadeSamples): Clean intro and body from original audio.
 *   Plays cleanly at t=0 on initial game start with full transients.
 * - [trimmedLength - crossfadeSamples .. trimmedLength): Equal-power crossfade where
 *   the release/decay tail fades out and the track head fades in.
 *
 * When playback reaches loopEnd (trimmedLength / sampleRate), Web Audio loops back to
 * loopStart (crossfadeSamples / sampleRate). Since the crossfade region already faded
 * into the track head [0 .. crossfadeSamples), the transition into crossfadeSamples
 * is perfectly continuous.
 */
export function createSeamlessLoopBuffer(
  ctx: BaseAudioContext,
  rawBuffer: AudioBuffer,
  boundaries: AudioBoundaries,
  crossfadeDurationSec = DEFAULT_CROSSFADE_SEC,
): SeamlessLoopResult {
  const sampleRate = rawBuffer.sampleRate;
  const numChannels = rawBuffer.numberOfChannels;
  const startSample = Math.max(0, boundaries.startSample);
  const endSample = Math.min(rawBuffer.length, boundaries.endSample);
  const trimmedLength = endSample - startSample;

  if (trimmedLength <= 0) {
    return {
      buffer: rawBuffer,
      loopStartSec: 0,
      loopEndSec: rawBuffer.duration,
    };
  }

  // Cap crossfade at 25% of audio length to prevent collapsing short tracks
  const maxCrossfade = Math.floor(trimmedLength * 0.25);
  const targetCrossfade = Math.floor(crossfadeDurationSec * sampleRate);
  const crossfadeSamples = Math.min(targetCrossfade, maxCrossfade);

  // If track is very short or crossfade is negligible, return trimmed slice
  if (crossfadeSamples < MIN_SAMPLES) {
    const sliced = ctx.createBuffer(numChannels, trimmedLength, sampleRate);
    for (let c = 0; c < numChannels; c++) {
      const src = rawBuffer.getChannelData(c);
      sliced.getChannelData(c).set(src.subarray(startSample, endSample));
    }
    return {
      buffer: sliced,
      loopStartSec: 0,
      loopEndSec: sliced.duration,
    };
  }

  const loopedBuffer = ctx.createBuffer(numChannels, trimmedLength, sampleRate);

  // Pre-calculate equal-power sin/cos curves: sin^2(x) + cos^2(x) = 1.0 (constant acoustic power)
  const halfPi = Math.PI / 2;
  const fadeInWeights = new Float32Array(crossfadeSamples);
  const fadeOutWeights = new Float32Array(crossfadeSamples);
  for (let i = 0; i < crossfadeSamples; i++) {
    const progress = i / crossfadeSamples;
    fadeInWeights[i] = Math.sin(progress * halfPi);
    fadeOutWeights[i] = Math.cos(progress * halfPi);
  }

  const bodyLength = trimmedLength - crossfadeSamples;
  const tailStart = endSample - crossfadeSamples;

  for (let c = 0; c < numChannels; c++) {
    const src = rawBuffer.getChannelData(c);
    const dst = loopedBuffer.getChannelData(c);

    // 1. Clean intro & body: original audio from startSample
    dst.set(src.subarray(startSample, startSample + bodyLength), 0);

    // 2. Crossfade region: tail fading out, head fading in with amplitude clamping
    for (let i = 0; i < crossfadeSamples; i++) {
      const headSample = src[startSample + i];
      const tailSample = src[tailStart + i];
      const mixed =
        headSample * fadeInWeights[i] + tailSample * fadeOutWeights[i];
      dst[bodyLength + i] = Math.max(-1, Math.min(1, mixed));
    }
  }

  return {
    buffer: loopedBuffer,
    loopStartSec: crossfadeSamples / sampleRate,
    loopEndSec: loopedBuffer.duration,
  };
}

/**
 * Shuffles through the supplied playlist indefinitely using a hidden HTML audio
 * element, while respecting game playback state and platform mute events.
 */
function shuffleTrackIndices(
  trackCount: number,
  previousTrackIndex?: number,
): number[] {
  const indices = Array.from({length: trackCount}, (_, index) => index);
  for (let index = indices.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [indices[index], indices[swapIndex]] = [indices[swapIndex], indices[index]];
  }
  if (
    indices.length > 1 &&
    indices[0] === previousTrackIndex
  ) {
    [indices[0], indices[1]] = [indices[1], indices[0]];
  }
  return indices;
}

export function BackgroundMusic({
  playlist,
  isPlaying,
  isMuted = false,
  volume = DEFAULT_VOLUME,
  skipRequest = 0,
  onTrackChange,
}: BackgroundMusicProps): React.ReactElement | null {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const shuffledTrackIndicesRef = useRef<number[]>([]);
  const [currentTrackIndex, setCurrentTrackIndex] = useState(() => {
    const shuffledIndices = shuffleTrackIndices(playlist.length);
    const firstTrackIndex = shuffledIndices.shift();
    shuffledTrackIndicesRef.current = shuffledIndices;
    return firstTrackIndex ?? -1;
  });
  const currentTrackIndexRef = useRef(currentTrackIndex);
  const previousSkipRequestRef = useRef(skipRequest);
  const [platformMuted, setPlatformMuted] = useState(false);
  const effectiveMuted = isMuted || platformMuted;
  const currentTrack = playlist[currentTrackIndex];
  const lastNotifiedTrackRef = useRef<string | null>(null);
  const wasPlayingRef = useRef(false);

  useEffect(() => {
    const handlePlatformMute = (e: Event) => {
      const customEvent = e as CustomEvent<{muted: boolean}>;
      if (typeof customEvent.detail?.muted === 'boolean') {
        setPlatformMuted(customEvent.detail.muted);
      }
    };
    window.addEventListener('playground-mute', handlePlatformMute);
    return () => {
      window.removeEventListener('playground-mute', handlePlatformMute);
    };
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;

    audio.muted = effectiveMuted;
    audio.volume = Math.max(0, Math.min(1, volume));
    if (isPlaying) {
      void audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }, [currentTrack, effectiveMuted, isPlaying, volume]);

  const advanceTrack = useCallback(() => {
    if (playlist.length === 0) return;
    if (shuffledTrackIndicesRef.current.length === 0) {
      shuffledTrackIndicesRef.current = shuffleTrackIndices(
        playlist.length,
        currentTrackIndexRef.current,
      );
    }
    const nextTrackIndex = shuffledTrackIndicesRef.current.shift();
    if (nextTrackIndex !== undefined) {
      currentTrackIndexRef.current = nextTrackIndex;
      setCurrentTrackIndex(nextTrackIndex);
    }
  }, [playlist.length]);

  useEffect(() => {
    const requests = skipRequest - previousSkipRequestRef.current;
    previousSkipRequestRef.current = skipRequest;
    for (let request = 0; request < requests; request++) {
      advanceTrack();
    }
  }, [advanceTrack, skipRequest]);

  if (!currentTrack) return null;
  return (
    <audio
      ref={audioRef}
      src={currentTrack}
      onEnded={advanceTrack}
      onPlaying={() => {
        if (!currentTrack) return;
        if (lastNotifiedTrackRef.current === currentTrack) return;
        lastNotifiedTrackRef.current = currentTrack;
        onTrackChange?.(currentTrack);
      }}
      preload="auto"
      style={{display: 'none'}}
    />
  );
}

// tslint:disable-next-line:no-default-export
export default BackgroundMusic;
