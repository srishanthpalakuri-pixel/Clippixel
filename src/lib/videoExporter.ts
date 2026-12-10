import type { CaptionCue, CaptionStyle, ShortClip, VideoSource } from '../types';
import { renderVerticalFrame } from './captionRenderer';

export interface ExportOptions {
  source: VideoSource;
  clip: ShortClip;
  captions: CaptionCue[];
  captionStyle: CaptionStyle;
  resolution: '720p' | '1080p';
  demoImages: Record<string, HTMLImageElement>;
  onProgress: (percent: number) => void;
  signal: AbortSignal;
}

export interface ExportResult {
  blob: Blob;
  extension: string;
  mimeType: string;
  filename: string;
}

function pickSupportedMimeType(hasAudio: boolean): { mimeType?: string; extension: string } {
  const candidates = hasAudio
    ? [
        { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
        { mimeType: 'video/mp4', extension: 'mp4' },
        { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
        { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
        { mimeType: 'video/webm', extension: 'webm' },
      ]
    : [
        { mimeType: 'video/webm;codecs=vp9', extension: 'webm' },
        { mimeType: 'video/webm;codecs=vp8', extension: 'webm' },
        { mimeType: 'video/webm', extension: 'webm' },
        { mimeType: 'video/mp4', extension: 'mp4' },
      ];

  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: undefined, extension: 'webm' };
}

function slugifyFilename(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'youtube-short'
  );
}

export async function exportVerticalClip(options: ExportOptions): Promise<ExportResult> {
  const {
    source,
    clip,
    captions,
    captionStyle,
    resolution,
    demoImages,
    onProgress,
    signal,
  } = options;

  const outW = resolution === '1080p' ? 1080 : 720;
  const outH = resolution === '1080p' ? 1920 : 1280;

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize video export canvas.');
  }

  const clipDuration = Math.max(1, clip.endTime - clip.startTime);

  const canvasStream = canvas.captureStream(30);
  const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

  let exportVideo: HTMLVideoElement | null = null;
  let audioCtx: AudioContext | null = null;

  if (source.kind === 'file' && source.url) {
    exportVideo = document.createElement('video');
    exportVideo.src = source.url;
    exportVideo.playsInline = true;
    exportVideo.crossOrigin = 'anonymous';
    exportVideo.preload = 'auto';

    await new Promise<void>((resolve, reject) => {
      if (!exportVideo) return reject(new Error('Export video missing'));
      exportVideo.onloadedmetadata = () => resolve();
      exportVideo.onerror = () => reject(new Error('Failed to load source video for export.'));
    });

    exportVideo.currentTime = clip.startTime;
    await new Promise<void>((resolve) => {
      if (!exportVideo) return resolve();
      exportVideo.onseeked = () => resolve();
    });

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtx = new AudioCtx();
      const mediaSource = audioCtx.createMediaElementSource(exportVideo);
      const dest = audioCtx.createMediaStreamDestination();
      mediaSource.connect(dest);
      dest.stream.getAudioTracks().forEach((track) => combinedTracks.push(track));
    } catch {
      // Proceed with video-only stream if browser restricts audio capture
    }
  }

  const hasAudio = combinedTracks.some((t) => t.kind === 'audio');
  const picked = pickSupportedMimeType(hasAudio);
  const finalStream = new MediaStream(combinedTracks);
  const chunks: BlobPart[] = [];

  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(finalStream, {
      ...(picked.mimeType ? { mimeType: picked.mimeType } : {}),
      videoBitsPerSecond: resolution === '1080p' ? 8_000_000 : 4_800_000,
    });
  } catch {
    recorder = new MediaRecorder(finalStream);
  }

  const resolvedMime = recorder.mimeType || picked.mimeType || 'video/webm';
  const extension = resolvedMime.includes('mp4') ? 'mp4' : 'webm';

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const stoppedPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: resolvedMime }));
    };
    recorder.onerror = () => {
      reject(new Error('MediaRecorder encountered an encoding error.'));
    };
  });

  let rafId = 0;

  const cleanup = () => {
    cancelAnimationFrame(rafId);
    if (exportVideo) {
      exportVideo.pause();
      exportVideo.src = '';
    }
    finalStream.getTracks().forEach((t) => t.stop());
    if (audioCtx) {
      audioCtx.close().catch(() => {});
    }
  };

  signal.addEventListener('abort', () => {
    cleanup();
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
  });

  recorder.start(250);

  if (source.kind === 'file' && exportVideo) {
    await exportVideo.play();
    const vid = exportVideo;

    await new Promise<void>((resolve) => {
      const renderLoop = () => {
        if (signal.aborted) {
          resolve();
          return;
        }
        const now = vid.currentTime;
        const activeCue = captions.find((c) => now >= c.start && now <= c.end);
        renderVerticalFrame({
          ctx,
          media: vid,
          srcW: vid.videoWidth || source.width,
          srcH: vid.videoHeight || source.height,
          outW,
          outH,
          framing: clip.framing,
          currentTime: now,
          activeCue,
          captionStyle,
          showSafeZones: false,
        });

        const pct = Math.min(99, Math.round(((now - clip.startTime) / clipDuration) * 100));
        onProgress(Math.max(0, pct));

        if (now >= clip.endTime || vid.ended) {
          vid.pause();
          resolve();
          return;
        }
        rafId = requestAnimationFrame(renderLoop);
      };
      rafId = requestAnimationFrame(renderLoop);
    });
  } else {
    // Demo footage real-time canvas export (capped at 12s max or clipDuration at 2x speed for snappy demo export)
    const startWall = performance.now();
    const playbackSpeed = clipDuration > 14 ? 2 : 1;
    const totalWallMs = (clipDuration / playbackSpeed) * 1000;

    await new Promise<void>((resolve) => {
      const renderDemoLoop = (nowMs: number) => {
        if (signal.aborted) {
          resolve();
          return;
        }
        const elapsedMs = nowMs - startWall;
        const progress = Math.min(1, elapsedMs / totalWallMs);
        const currentTime = clip.startTime + progress * clipDuration;

        const scene =
          source.demoScenes?.find(
            (s) => currentTime >= s.startTime && currentTime <= s.endTime
          ) ?? source.demoScenes?.[0];
        const img = scene ? demoImages[scene.imageSrc] : null;
        const drift = scene
          ? Math.sin((currentTime - scene.startTime) * 0.45) * scene.panDrift
          : 0;
        const activeCue = captions.find((c) => currentTime >= c.start && currentTime <= c.end);

        renderVerticalFrame({
          ctx,
          media: img && img.complete ? img : null,
          srcW: img?.naturalWidth || 1920,
          srcH: img?.naturalHeight || 1080,
          outW,
          outH,
          framing: clip.framing,
          currentTime,
          activeCue,
          captionStyle,
          showSafeZones: false,
          subtleMotionOffset: drift,
        });

        onProgress(Math.min(99, Math.round(progress * 100)));

        if (progress >= 1) {
          resolve();
          return;
        }
        rafId = requestAnimationFrame(renderDemoLoop);
      };
      rafId = requestAnimationFrame(renderDemoLoop);
    });
  }

  if (signal.aborted) {
    throw new DOMException('Export cancelled', 'AbortError');
  }

  if (recorder.state !== 'inactive') {
    recorder.stop();
  }

  const blob = await stoppedPromise;
  cleanup();
  onProgress(100);

  return {
    blob,
    extension,
    mimeType: resolvedMime,
    filename: `${slugifyFilename(clip.title)}-9x16.${extension}`,
  };
}

export function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
