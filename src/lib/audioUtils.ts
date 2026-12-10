import type { CaptionCue, DemoScene, KeyframeSample } from '../types';

export function formatTimecode(seconds: number, showTenths = false): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  const base = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return showTenths ? `${base}.${tenths}` : base;
}

function formatSrtTimestamp(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe % 1) * 1000);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function generateSrt(
  captions: CaptionCue[],
  clipStart: number,
  clipEnd: number
): string {
  const relevant = captions
    .filter((c) => c.end > clipStart && c.start < clipEnd)
    .sort((a, b) => a.start - b.start);

  return relevant
    .map((cue, index) => {
      const start = Math.max(0, cue.start - clipStart);
      const end = Math.max(start + 0.2, Math.min(clipEnd - clipStart, cue.end - clipStart));
      return `${index + 1}\n${formatSrtTimestamp(start)} --> ${formatSrtTimestamp(end)}\n${cue.text.trim()}\n`;
    })
    .join('\n');
}

export function computeWaveformFromBuffer(buffer: AudioBuffer, bars = 140): number[] {
  const channel = buffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(channel.length / bars));
  const peaks: number[] = [];
  let maxPeak = 0.01;

  for (let i = 0; i < bars; i++) {
    const start = i * blockSize;
    const end = Math.min(channel.length, start + blockSize);
    let sumSq = 0;
    const step = Math.max(1, Math.floor((end - start) / 256));
    let count = 0;
    for (let j = start; j < end; j += step) {
      const v = channel[j];
      sumSq += v * v;
      count++;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, count));
    peaks.push(rms);
    if (rms > maxPeak) maxPeak = rms;
  }

  return peaks.map((p) => Math.max(0.08, Math.min(1, p / maxPeak)));
}

export async function decodeVideoAudioBuffer(file: File): Promise<AudioBuffer | null> {
  // Skip decoding extremely large files (> 220MB) in browser memory to prevent OOM
  if (file.size > 220 * 1024 * 1024) {
    return null;
  }
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  const ctx = new AudioCtx();
  try {
    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    return audioBuffer;
  } catch {
    return null;
  } finally {
    await ctx.close().catch(() => {});
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Downsamples a slice of an AudioBuffer to compact mono 16-bit PCM WAV (base64).
 * Automatically scales sample rate (16kHz -> 8kHz) so even long videos stay under 16MB.
 */
export function encodeAudioSliceToWavBase64(
  buffer: AudioBuffer,
  startSec = 0,
  endSec?: number
): { base64: string; mimeType: string; actualDuration: number } {
  const safeStart = Math.max(0, Math.min(buffer.duration, startSec));
  const safeEnd = Math.max(safeStart + 0.5, Math.min(buffer.duration, endSec ?? buffer.duration));
  // Cap full analysis slice at 18 minutes max so payload stays well within server JSON limits
  const maxAnalyzableSeconds = 18 * 60;
  const effectiveEnd = Math.min(safeEnd, safeStart + maxAnalyzableSeconds);
  const sliceDuration = effectiveEnd - safeStart;

  const targetRate = sliceDuration > 240 ? 8000 : 16000;
  const sourceRate = buffer.sampleRate;
  const ratio = sourceRate / targetRate;

  const startSample = Math.floor(safeStart * sourceRate);
  const endSample = Math.min(buffer.length, Math.floor(effectiveEnd * sourceRate));
  const sourceLength = Math.max(1, endSample - startSample);
  const outLength = Math.max(1, Math.floor(sourceLength / ratio));

  const numChannels = buffer.numberOfChannels;
  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  const wavBuffer = new ArrayBuffer(44 + outLength * 2);
  const view = new DataView(wavBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + outLength * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, outLength * 2, true);

  let offset = 44;
  for (let i = 0; i < outLength; i++) {
    const srcIndex = startSample + Math.floor(i * ratio);
    let sample = 0;
    for (let c = 0; c < numChannels; c++) {
      sample += channels[c][Math.min(buffer.length - 1, srcIndex)] || 0;
    }
    sample = sample / numChannels;
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return {
    base64: arrayBufferToBase64(wavBuffer),
    mimeType: 'audio/wav',
    actualDuration: sliceDuration,
  };
}

export async function sampleVideoKeyframes(
  videoUrl: string,
  times: number[]
): Promise<KeyframeSample[]> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.src = videoUrl;
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    const canvas = document.createElement('canvas');
    const targetW = 480;
    const targetH = 270;
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');

    const results: KeyframeSample[] = [];
    let idx = 0;

    const cleanup = () => {
      video.src = '';
      video.load();
    };

    const seekNext = () => {
      if (idx >= times.length || !ctx) {
        cleanup();
        resolve(results);
        return;
      }
      const targetTime = Math.max(0, Math.min(video.duration - 0.1, times[idx]));
      video.currentTime = targetTime;
    };

    video.onloadedmetadata = () => {
      seekNext();
    };

    video.onseeked = () => {
      if (ctx) {
        ctx.drawImage(video, 0, 0, targetW, targetH);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        const base64 = dataUrl.split(',')[1] || '';
        results.push({
          time: Number(video.currentTime.toFixed(2)),
          dataBase64: base64,
          mimeType: 'image/jpeg',
        });
      }
      idx++;
      seekNext();
    };

    video.onerror = () => {
      cleanup();
      resolve(results);
    };
  });
}

export async function sampleDemoKeyframes(
  scenes: DemoScene[],
  imageMap: Record<string, HTMLImageElement>,
  times: number[]
): Promise<KeyframeSample[]> {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 270;
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];

  const results: KeyframeSample[] = [];
  for (const t of times) {
    const scene = scenes.find((s) => t >= s.startTime && t <= s.endTime) ?? scenes[0];
    if (!scene) continue;
    const img = imageMap[scene.imageSrc];
    if (!img || !img.complete || img.naturalWidth === 0) continue;

    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.75);
    const base64 = dataUrl.split(',')[1] || '';
    results.push({
      time: Number(t.toFixed(2)),
      dataBase64: base64,
      mimeType: 'image/jpeg',
    });
  }
  return results;
}
