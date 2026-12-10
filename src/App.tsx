import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, Loader2, X } from 'lucide-react';
import type {
  CaptionCue,
  CaptionStyle,
  ExportRecord,
  FramingConfig,
  ShortClip,
  VideoSource,
} from './types';
import {
  computeWaveformFromBuffer,
  decodeVideoAudioBuffer,
  encodeAudioSliceToWavBase64,
  generateSrt,
  sampleDemoKeyframes,
  sampleVideoKeyframes,
} from './lib/audioUtils';
import { createDemoProject, DEFAULT_CAPTION_STYLE, DEMO_IMAGES } from './lib/demoProject';
import { triggerFileDownload } from './lib/videoExporter';
import { ClipSidebar } from './components/ClipSidebar';
import { VideoPreviewStage } from './components/VideoPreviewStage';
import { InspectorPanel } from './components/InspectorPanel';
import { TimelineBar } from './components/TimelineBar';
import { ImportView, type ImportSettings } from './components/ImportView';
import { ClipQueueView } from './components/ClipQueueView';
import { ExportsView } from './components/ExportsView';
import { ExportModal } from './components/ExportModal';

const EXPORTS_STORAGE_KEY = 'cutframe_export_history_v1';

type WorkspaceRoute = 'studio' | 'queue' | 'exports' | 'import';

interface NoticeBanner {
  type: 'info' | 'success' | 'error';
  message: string;
}

function loadSavedExports(): ExportRecord[] {
  try {
    const raw = localStorage.getItem(EXPORTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const initialDemo = createDemoProject();

  const [route, setRoute] = useState<WorkspaceRoute>('studio');
  const [source, setSource] = useState<VideoSource>(initialDemo.source);
  const [clips, setClips] = useState<ShortClip[]>(initialDemo.clips);
  const [activeClipId, setActiveClipId] = useState<string>(initialDemo.clips[0].id);
  const [captions, setCaptions] = useState<CaptionCue[]>(initialDemo.captions);
  const [captionStyle, setCaptionStyle] = useState<CaptionStyle>(DEFAULT_CAPTION_STYLE);
  const [exportRecords, setExportRecords] = useState<ExportRecord[]>(() => loadSavedExports());

  const [importSettings, setImportSettings] = useState<ImportSettings>({
    autoAnalyze: true,
    targetClipCount: 4,
    preferredLength: 'medium',
  });

  // Playback state
  const [currentTime, setCurrentTime] = useState<number>(initialDemo.clips[0].startTime);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [loopClip, setLoopClip] = useState<boolean>(true);
  const [showSafeZones, setShowSafeZones] = useState<boolean>(false);

  // Async AI & export states
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [isTranscribing, setIsTranscribing] = useState<boolean>(false);
  const [isAutoFraming, setIsAutoFraming] = useState<boolean>(false);
  const [autoFrameNote, setAutoFrameNote] = useState<string | null>(null);
  const [exportClipId, setExportClipId] = useState<string | null>(null);
  const [notice, setNotice] = useState<NoticeBanner | null>(null);

  // Media refs
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioBufferRef = useRef<AudioBuffer | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const [demoImages, setDemoImages] = useState<Record<string, HTMLImageElement>>({});

  const activeClip = clips.find((c) => c.id === activeClipId) ?? clips[0];

  // Preload demo studio high-res images
  useEffect(() => {
    const entries = Object.values(DEMO_IMAGES);
    const loaded: Record<string, HTMLImageElement> = {};
    let mounted = true;

    entries.forEach((src) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = src;
      img.onload = () => {
        loaded[src] = img;
        if (mounted) {
          setDemoImages({ ...loaded });
        }
      };
    });

    return () => {
      mounted = false;
    };
  }, []);

  // Persist export history (strip session-only blobUrl)
  useEffect(() => {
    try {
      const serializable = exportRecords.map(({ blobUrl: _unused, ...rest }) => rest);
      localStorage.setItem(EXPORTS_STORAGE_KEY, JSON.stringify(serializable));
    } catch {
      // Ignore storage quota errors
    }
  }, [exportRecords]);

  // Cleanup object URL on unmount
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  // Playback clock for Demo Mode & File Mode sync
  useEffect(() => {
    if (!isPlaying) return;

    if (source.kind === 'file' && videoRef.current) {
      const vid = videoRef.current;
      vid.play().catch(() => setIsPlaying(false));
      let raf = 0;

      const tick = () => {
        const t = vid.currentTime;
        if (activeClip && t >= activeClip.endTime) {
          if (loopClip) {
            vid.currentTime = activeClip.startTime;
            setCurrentTime(activeClip.startTime);
          } else {
            vid.pause();
            setIsPlaying(false);
            setCurrentTime(activeClip.endTime);
            return;
          }
        } else {
          setCurrentTime(t);
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);

      return () => {
        cancelAnimationFrame(raf);
        vid.pause();
      };
    }

    // Demo mode virtual playback clock
    let last = performance.now();
    let raf = 0;

    const tickDemo = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setCurrentTime((prev) => {
        const next = prev + dt;
        if (activeClip && next >= activeClip.endTime) {
          if (loopClip) return activeClip.startTime;
          setIsPlaying(false);
          return activeClip.endTime;
        }
        if (next >= source.duration) {
          setIsPlaying(false);
          return source.duration;
        }
        return next;
      });
      raf = requestAnimationFrame(tickDemo);
    };

    raf = requestAnimationFrame(tickDemo);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, source.kind, source.duration, activeClip, loopClip]);

  const handleSeek = useCallback(
    (time: number) => {
      const clamped = Math.max(0, Math.min(source.duration, time));
      setCurrentTime(clamped);
      if (source.kind === 'file' && videoRef.current) {
        videoRef.current.currentTime = clamped;
      }
    },
    [source.duration, source.kind]
  );

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      if (!prev && activeClip) {
        if (currentTime < activeClip.startTime || currentTime >= activeClip.endTime - 0.1) {
          handleSeek(activeClip.startTime);
        }
      }
      return !prev;
    });
  }, [activeClip, currentTime, handleSeek]);

  // Keyboard shortcuts (Space, Left/Right, [ / ])
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (route !== 'studio' || exportClipId) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        handleSeek(currentTime - 1);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        handleSeek(currentTime + 1);
      } else if (e.key === '[' && activeClip) {
        e.preventDefault();
        const nextStart = Math.min(activeClip.endTime - 3, currentTime);
        setClips((prev) =>
          prev.map((c) => (c.id === activeClip.id ? { ...c, startTime: Math.max(0, nextStart) } : c))
        );
      } else if (e.key === ']' && activeClip) {
        e.preventDefault();
        const nextEnd = Math.max(activeClip.startTime + 3, currentTime);
        setClips((prev) =>
          prev.map((c) =>
            c.id === activeClip.id ? { ...c, endTime: Math.min(source.duration, nextEnd) } : c
          )
        );
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [route, exportClipId, handleTogglePlay, handleSeek, currentTime, activeClip, source.duration]);

  // Run full AI Video Analysis (Clips + Captions + Suggested Framing)
  const runVideoAnalysis = useCallback(
    async (targetSource: VideoSource, audioBuf: AudioBuffer | null, settings: ImportSettings) => {
      setIsAnalyzing(true);
      setNotice({
        type: 'info',
        message: 'Analyzing audio and keyframes to discover YouTube Shorts clips and captions...',
      });

      try {
        let audioBase64: string | undefined;
        let audioMimeType = 'audio/wav';

        if (audioBuf) {
          const encoded = encodeAudioSliceToWavBase64(audioBuf, 0, targetSource.duration);
          audioBase64 = encoded.base64;
          audioMimeType = encoded.mimeType;
        }

        const sampleCount = 5;
        const times = Array.from({ length: sampleCount }, (_, i) =>
          Number(((targetSource.duration * (i + 0.5)) / sampleCount).toFixed(2))
        );

        const keyframes =
          targetSource.kind === 'file' && targetSource.url
            ? await sampleVideoKeyframes(targetSource.url, times)
            : [];

        if (!audioBase64 && keyframes.length === 0) {
          throw new Error(
            'Could not extract audio or frames from this video. Try an MP4 or WebM file with standard AAC/Opus audio.'
          );
        }

        const res = await fetch('/api/analyze-video', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64,
            audioMimeType,
            duration: targetSource.duration,
            videoTitle: targetSource.title,
            keyframes,
            targetClipCount: settings.targetClipCount,
            preferredLength: settings.preferredLength,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Video analysis failed.');
        }

        const rawClips = Array.isArray(data.clips) ? data.clips : [];
        if (rawClips.length > 0) {
          const nextClips: ShortClip[] = rawClips.map(
            (
              c: {
                title?: string;
                hook?: string;
                reason?: string;
                hashtags?: string[];
                startTime?: number;
                endTime?: number;
                framingMode?: string;
                suggestedPanX?: number;
              },
              idx: number
            ) => {
              const start = Math.max(0, Math.min(targetSource.duration - 3, Number(c.startTime) || 0));
              const end = Math.min(
                targetSource.duration,
                Math.max(start + 5, Number(c.endTime) || Math.min(targetSource.duration, start + 35))
              );
              const mode =
                c.framingMode === 'split' || c.framingMode === 'blur' ? c.framingMode : 'fill';
              const panX = Math.max(-0.85, Math.min(0.85, Number(c.suggestedPanX) || 0));

              return {
                id: `ai-clip-${Date.now()}-${idx}`,
                title: c.title || `Highlight Clip ${idx + 1}`,
                hook: c.hook || '',
                reason: c.reason || '',
                hashtags:
                  Array.isArray(c.hashtags) && c.hashtags.length > 0
                    ? c.hashtags
                    : ['#YouTubeShorts'],
                startTime: Number(start.toFixed(2)),
                endTime: Number(end.toFixed(2)),
                favorite: idx === 0,
                exportedCount: 0,
                framing: {
                  mode,
                  panX,
                  panY: 0,
                  zoom: mode === 'fill' ? 1.05 : 1.0,
                  splitTopPanX: -0.52,
                  splitBottomPanX: 0.52,
                  keyframes: [],
                },
              };
            }
          );

          setClips(nextClips);
          setActiveClipId(nextClips[0].id);
          setCurrentTime(nextClips[0].startTime);
          if (videoRef.current) {
            videoRef.current.currentTime = nextClips[0].startTime;
          }
        }

        const rawCaptions = Array.isArray(data.captions) ? data.captions : [];
        if (rawCaptions.length > 0) {
          const nextCaptions: CaptionCue[] = rawCaptions.map(
            (
              cue: { start?: number; end?: number; text?: string; speaker?: string },
              idx: number
            ) => ({
              id: `ai-cue-${Date.now()}-${idx}`,
              start: Math.max(0, Number(cue.start) || 0),
              end: Math.max((Number(cue.start) || 0) + 0.4, Number(cue.end) || 1),
              text: String(cue.text || '').trim(),
              speaker: cue.speaker,
            })
          );
          setCaptions(nextCaptions);
        }

        if (data.summary) {
          setSource((prev) => ({ ...prev, summary: data.summary }));
        }

        setNotice({
          type: 'success',
          message: `Found ${rawClips.length} vertical clip${rawClips.length === 1 ? '' : 's'} and ${rawCaptions.length} caption cues.`,
        });
      } catch (err) {
        setNotice({
          type: 'error',
          message: err instanceof Error ? err.message : 'AI analysis failed.',
        });
      } finally {
        setIsAnalyzing(false);
      }
    },
    []
  );

  // Import a local long-format video file
  const handleImportFile = async (file: File) => {
    setIsPlaying(false);
    setAutoFrameNote(null);
    setNotice({ type: 'info', message: `Loading "${file.name}"...` });

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;

    // Probe video metadata cleanly
    const probe = document.createElement('video');
    probe.src = url;
    probe.preload = 'metadata';

    try {
      await new Promise<void>((resolve, reject) => {
        probe.onloadedmetadata = () => resolve();
        probe.onerror = () => reject(new Error('Browser could not decode this video format. Try MP4 (H.264) or WebM.'));
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unsupported video file.',
      });
      return;
    }

    const duration = Math.max(1, probe.duration || 30);
    const width = probe.videoWidth || 1920;
    const height = probe.videoHeight || 1080;
    const cleanTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');

    // Decode audio buffer & extract real waveform peaks
    const audioBuffer = await decodeVideoAudioBuffer(file);
    audioBufferRef.current = audioBuffer;
    const waveform = audioBuffer
      ? computeWaveformFromBuffer(audioBuffer, 140)
      : Array.from({ length: 140 }, (_, i) => 0.25 + 0.15 * Math.sin(i * 0.4));

    const newSource: VideoSource = {
      kind: 'file',
      title: cleanTitle,
      url,
      file,
      duration,
      width,
      height,
      waveform,
    };

    const initialEnd = Math.min(duration, 45);
    const defaultClip: ShortClip = {
      id: `clip-${Date.now()}`,
      title: `${cleanTitle} — Clip 1`,
      hook: '',
      reason: 'Initial clip selection',
      hashtags: ['#YouTubeShorts'],
      startTime: 0,
      endTime: Number(initialEnd.toFixed(2)),
      favorite: false,
      exportedCount: 0,
      framing: {
        mode: 'fill',
        panX: 0,
        panY: 0,
        zoom: 1,
        splitTopPanX: -0.5,
        splitBottomPanX: 0.5,
        keyframes: [],
      },
    };

    setSource(newSource);
    setClips([defaultClip]);
    setActiveClipId(defaultClip.id);
    setCaptions([]);
    setCurrentTime(0);
    setRoute('studio');

    if (importSettings.autoAnalyze) {
      runVideoAnalysis(newSource, audioBuffer, importSettings);
    } else {
      setNotice({
        type: 'success',
        message: `Loaded "${cleanTitle}". Trim on the timeline or click AI Find Clips & Captions anytime.`,
      });
    }
  };

  const handleLoadDemo = () => {
    setIsPlaying(false);
    setAutoFrameNote(null);
    audioBufferRef.current = null;
    const demo = createDemoProject();
    setSource(demo.source);
    setClips(demo.clips);
    setActiveClipId(demo.clips[0].id);
    setCaptions(demo.captions);
    setCurrentTime(demo.clips[0].startTime);
    setRoute('studio');
    setNotice({
      type: 'success',
      message: 'Sample studio footage loaded with 3 pre-framed YouTube Shorts clips.',
    });
  };

  // Transcribe active clip range with word-level timing
  const handleTranscribeActiveClip = async () => {
    if (!activeClip || !audioBufferRef.current) return;
    setIsTranscribing(true);
    setNotice({ type: 'info', message: 'Generating word-synced captions for the active clip...' });

    try {
      const slice = encodeAudioSliceToWavBase64(
        audioBufferRef.current,
        activeClip.startTime,
        activeClip.endTime
      );
      const res = await fetch('/api/transcribe-clip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: slice.base64,
          audioMimeType: slice.mimeType,
          clipStart: activeClip.startTime,
          clipDuration: slice.actualDuration,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Clip transcription failed.');

      const incoming: CaptionCue[] = (data.captions ?? []).map(
        (
          cue: {
            start: number;
            end: number;
            text: string;
            words?: Array<{ word: string; start: number; end: number }>;
          },
          idx: number
        ) => ({
          id: `clip-cue-${Date.now()}-${idx}`,
          start: cue.start,
          end: cue.end,
          text: cue.text,
          words: cue.words,
        })
      );

      // Replace existing captions strictly inside this clip window, keeping captions elsewhere
      setCaptions((prev) => {
        const outside = prev.filter(
          (c) => c.end <= activeClip.startTime || c.start >= activeClip.endTime
        );
        return [...outside, ...incoming].sort((a, b) => a.start - b.start);
      });

      setNotice({
        type: 'success',
        message: `Generated ${incoming.length} word-synced caption cues for this clip.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Transcription failed.',
      });
    } finally {
      setIsTranscribing(false);
    }
  };

  // AI Auto-Frame subject tracking via Gemini Vision
  const handleAutoFrame = async () => {
    if (!activeClip) return;
    setIsAutoFraming(true);
    setAutoFrameNote(null);

    try {
      const span = Math.max(1, activeClip.endTime - activeClip.startTime);
      const times = [0.1, 0.35, 0.65, 0.9].map((ratio) =>
        Number((activeClip.startTime + span * ratio).toFixed(2))
      );

      const keyframes =
        source.kind === 'file' && source.url
          ? await sampleVideoKeyframes(source.url, times)
          : source.demoScenes
            ? await sampleDemoKeyframes(source.demoScenes, demoImages, times)
            : [];

      if (keyframes.length === 0) {
        throw new Error('Could not capture frames for AI subject detection.');
      }

      const res = await fetch('/api/auto-frame', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyframes,
          clipStart: activeClip.startTime,
          clipEnd: activeClip.endTime,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI auto-framing failed.');

      const mode =
        data.framingMode === 'split' || data.framingMode === 'blur' ? data.framingMode : 'fill';
      const points = Array.isArray(data.points) ? data.points : [];
      const mappedKeyframes = points.map(
        (p: { time?: number; panX?: number; panY?: number; zoom?: number }, idx: number) => ({
          id: `ai-kf-${Date.now()}-${idx}`,
          time: Number(p.time ?? times[idx] ?? activeClip.startTime),
          panX: Math.max(-0.9, Math.min(0.9, Number(p.panX) || 0)),
          panY: Math.max(-0.5, Math.min(0.5, Number(p.panY) || 0)),
          zoom: Math.max(1, Math.min(1.6, Number(p.zoom) || 1.05)),
        })
      );

      const primaryPoint = mappedKeyframes[0];

      setClips((prev) =>
        prev.map((c) =>
          c.id !== activeClip.id
            ? c
            : {
                ...c,
                framing: {
                  ...c.framing,
                  mode,
                  panX: primaryPoint ? primaryPoint.panX : c.framing.panX,
                  panY: primaryPoint ? primaryPoint.panY : c.framing.panY,
                  zoom: primaryPoint ? primaryPoint.zoom : c.framing.zoom,
                  splitTopPanX:
                    typeof data.splitTopPanX === 'number'
                      ? Math.max(-0.9, Math.min(0.9, data.splitTopPanX))
                      : c.framing.splitTopPanX,
                  splitBottomPanX:
                    typeof data.splitBottomPanX === 'number'
                      ? Math.max(-0.9, Math.min(0.9, data.splitBottomPanX))
                      : c.framing.splitBottomPanX,
                  keyframes: mode === 'fill' ? mappedKeyframes : [],
                },
              }
        )
      );

      if (data.note) setAutoFrameNote(data.note);
      setNotice({
        type: 'success',
        message: `Applied AI vertical framing (${mode === 'split' ? 'Split 2-Up' : mode === 'blur' ? 'Fit + Blur' : 'Fill 9:16'}).`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Auto-framing failed.',
      });
    } finally {
      setIsAutoFraming(false);
    }
  };

  // Clip management handlers
  const handleSelectClip = (id: string) => {
    const target = clips.find((c) => c.id === id);
    if (!target) return;
    setActiveClipId(id);
    setAutoFrameNote(null);
    handleSeek(target.startTime);
  };

  const handleCreateManualClip = () => {
    const start = Math.max(0, Math.min(source.duration - 5, currentTime));
    const end = Math.min(source.duration, start + 30);
    const nextClip: ShortClip = {
      id: `clip-${Date.now()}`,
      title: `Short Clip ${clips.length + 1}`,
      hook: '',
      reason: 'Manual clip selection',
      hashtags: ['#YouTubeShorts'],
      startTime: Number(start.toFixed(2)),
      endTime: Number(end.toFixed(2)),
      favorite: false,
      exportedCount: 0,
      framing: {
        mode: 'fill',
        panX: 0,
        panY: 0,
        zoom: 1,
        splitTopPanX: -0.5,
        splitBottomPanX: 0.5,
        keyframes: [],
      },
    };
    setClips((prev) => [...prev, nextClip]);
    setActiveClipId(nextClip.id);
    handleSeek(nextClip.startTime);
  };

  const handleDuplicateClip = (id: string) => {
    const orig = clips.find((c) => c.id === id);
    if (!orig) return;
    const copy: ShortClip = {
      ...orig,
      id: `clip-${Date.now()}`,
      title: `${orig.title} (Copy)`,
      framing: {
        ...orig.framing,
        keyframes: orig.framing.keyframes.map((k, i) => ({ ...k, id: `kf-copy-${Date.now()}-${i}` })),
      },
    };
    setClips((prev) => [...prev, copy]);
    setActiveClipId(copy.id);
  };

  const handleDeleteClip = (id: string) => {
    if (clips.length <= 1) return;
    const remaining = clips.filter((c) => c.id !== id);
    setClips(remaining);
    if (activeClipId === id && remaining[0]) {
      setActiveClipId(remaining[0].id);
      handleSeek(remaining[0].startTime);
    }
  };

  const handleUpdateClip = (clipId: string, updater: (prev: ShortClip) => ShortClip) => {
    setClips((prev) => prev.map((c) => (c.id === clipId ? updater(c) : c)));
  };

  const handleUpdateActiveFraming = (updater: (prev: FramingConfig) => FramingConfig) => {
    if (!activeClip) return;
    handleUpdateClip(activeClip.id, (prev) => ({
      ...prev,
      framing: updater(prev.framing),
    }));
  };

  const handleTrimClip = (clipId: string, startTime: number, endTime: number) => {
    handleUpdateClip(clipId, (prev) => ({ ...prev, startTime, endTime }));
  };

  const handleDownloadSrtForClip = (clipId: string) => {
    const target = clips.find((c) => c.id === clipId);
    if (!target) return;
    const srt = generateSrt(captions, target.startTime, target.endTime);
    if (!srt.trim()) {
      setNotice({ type: 'error', message: 'No caption cues exist in this clip range yet.' });
      return;
    }
    const slug = target.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 42) || 'captions';
    triggerFileDownload(new Blob([srt], { type: 'text/plain;charset=utf-8' }), `${slug}.srt`);
  };

  const handleAddCue = () => {
    if (!activeClip) return;
    const start = Number(
      Math.max(activeClip.startTime, Math.min(activeClip.endTime - 1.5, currentTime)).toFixed(2)
    );
    const end = Number(Math.min(activeClip.endTime, start + 2.5).toFixed(2));
    const newCue: CaptionCue = {
      id: `cue-${Date.now()}`,
      start,
      end,
      text: 'New caption line',
    };
    setCaptions((prev) => [...prev, newCue].sort((a, b) => a.start - b.start));
  };

  const exportTargetClip = exportClipId
    ? clips.find((c) => c.id === exportClipId) ?? activeClip
    : null;

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0B0C0E] text-[#F5F6F8]">
      {/* Hidden native HTML5 video element for uploaded local files */}
      {source.kind === 'file' && source.url && (
        <video
          ref={videoRef}
          src={source.url}
          muted={isMuted}
          playsInline
          preload="auto"
          className="hidden"
        />
      )}

      {/* Top Navigation Bar (Strict 3-zone contract, responsive spacing) */}
      <header className="h-14 shrink-0 flex items-center justify-between gap-4 lg:gap-8 px-4 lg:px-6 border-b border-white/[0.08] bg-[#0F1115]">
        {/* Zone 1: Single text wordmark */}
        <button
          type="button"
          onClick={() => setRoute('studio')}
          className="font-display text-lg font-bold tracking-tight text-[#F5F6F8] hover:text-white transition-colors whitespace-nowrap shrink-0"
        >
          Cutframe
        </button>

        {/* Zone 2: 4 concise single-line navigation links */}
        <nav className="flex items-center gap-4 lg:gap-7 text-sm font-medium overflow-x-auto">
          {(
            [
              { id: 'studio', label: 'Studio' },
              { id: 'queue', label: 'Clip Queue' },
              { id: 'exports', label: 'Downloads' },
              { id: 'import', label: 'Import Video' },
            ] as Array<{ id: WorkspaceRoute; label: string }>
          ).map((item) => {
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setRoute(item.id)}
                className={`relative py-4 text-[13px] transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'text-[#F5F6F8]' : 'text-[#8B93A3] hover:text-[#F5F6F8]'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#FF3B30]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="shrink-0">
          {route === 'import' ? (
            <button
              type="button"
              onClick={() => setRoute('studio')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-[#FF3B30] hover:bg-[#E53228] text-white transition-colors whitespace-nowrap shrink-0"
            >
              Open Studio
            </button>
          ) : (
            <button
              type="button"
              onClick={() => activeClip && setExportClipId(activeClip.id)}
              disabled={!activeClip}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-[#FF3B30] hover:bg-[#E53228] disabled:opacity-45 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download Short
            </button>
          )}
        </div>
      </header>

      {/* Contextual Notice / Progress Strip */}
      {notice && (
        <div
          className={`shrink-0 flex items-center justify-between gap-4 px-6 py-2 text-xs border-b ${
            notice.type === 'error'
              ? 'bg-[#FF3B30]/12 border-[#FF3B30]/30 text-[#FCA5A5]'
              : notice.type === 'success'
                ? 'bg-[#22C55E]/10 border-[#22C55E]/25 text-[#86EFAC]'
                : 'bg-[#171B24] border-white/[0.08] text-[#CBD2DC]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {notice.type === 'error' ? (
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            ) : notice.type === 'success' ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-[#FF3B30]" />
            )}
            <span className="truncate">{notice.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="p-0.5 opacity-75 hover:opacity-100 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Route Viewport */}
      {route === 'studio' && activeClip && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 flex min-h-0">
            <ClipSidebar
              clips={clips}
              activeClipId={activeClip.id}
              isAnalyzing={isAnalyzing}
              canAutoAnalyze={source.kind === 'file'}
              onSelectClip={handleSelectClip}
              onCreateManualClip={handleCreateManualClip}
              onDuplicateClip={handleDuplicateClip}
              onDeleteClip={handleDeleteClip}
              onToggleFavorite={(id) =>
                handleUpdateClip(id, (prev) => ({ ...prev, favorite: !prev.favorite }))
              }
              onRunAutoAnalyze={() =>
                runVideoAnalysis(source, audioBufferRef.current, importSettings)
              }
            />

            <VideoPreviewStage
              source={source}
              clip={activeClip}
              captions={captions}
              captionStyle={captionStyle}
              videoRef={videoRef}
              demoImages={demoImages}
              currentTime={currentTime}
              isPlaying={isPlaying}
              isMuted={isMuted}
              loopClip={loopClip}
              showSafeZones={showSafeZones}
              onTogglePlay={handleTogglePlay}
              onSeek={handleSeek}
              onToggleMute={() => setIsMuted((m) => !m)}
              onToggleLoop={() => setLoopClip((l) => !l)}
              onToggleSafeZones={() => setShowSafeZones((s) => !s)}
              onUpdateFraming={handleUpdateActiveFraming}
              onOpenExport={() => setExportClipId(activeClip.id)}
            />

            <InspectorPanel
              clip={activeClip}
              captions={captions}
              captionStyle={captionStyle}
              currentTime={currentTime}
              isAutoFraming={isAutoFraming}
              isTranscribing={isTranscribing}
              canTranscribeClip={source.kind === 'file' && audioBufferRef.current !== null}
              autoFrameNote={autoFrameNote}
              onUpdateClip={handleUpdateClip}
              onUpdateFraming={handleUpdateActiveFraming}
              onUpdateCaptionStyle={setCaptionStyle}
              onUpdateCue={(cueId, patch) =>
                setCaptions((prev) =>
                  prev.map((c) => (c.id === cueId ? { ...c, ...patch } : c))
                )
              }
              onAddCue={handleAddCue}
              onDeleteCue={(cueId) =>
                setCaptions((prev) => prev.filter((c) => c.id !== cueId))
              }
              onSeek={handleSeek}
              onRunAutoFrame={handleAutoFrame}
              onRunTranscribeClip={handleTranscribeActiveClip}
              onDownloadSrt={() => handleDownloadSrtForClip(activeClip.id)}
            />
          </div>

          <TimelineBar
            source={source}
            clips={clips}
            activeClip={activeClip}
            captions={captions}
            currentTime={currentTime}
            onSeek={handleSeek}
            onSelectClip={handleSelectClip}
            onTrimClip={handleTrimClip}
          />
        </div>
      )}

      {route === 'queue' && (
        <ClipQueueView
          source={source}
          clips={clips}
          onOpenClip={(clipId) => {
            handleSelectClip(clipId);
            setRoute('studio');
          }}
          onExportClip={(clipId) => setExportClipId(clipId)}
          onDownloadSrt={handleDownloadSrtForClip}
          onToggleFavorite={(clipId) =>
            handleUpdateClip(clipId, (prev) => ({ ...prev, favorite: !prev.favorite }))
          }
        />
      )}

      {route === 'exports' && (
        <ExportsView
          records={exportRecords}
          onClearHistory={() => setExportRecords([])}
          onGoToStudio={() => setRoute('studio')}
          onReExportClip={(clipId) => {
            const exists = clips.find((c) => c.id === clipId);
            setExportClipId(exists ? exists.id : activeClip?.id ?? null);
          }}
        />
      )}

      {route === 'import' && (
        <ImportView
          settings={importSettings}
          hasActiveProject={clips.length > 0}
          isBusy={isAnalyzing}
          onUpdateSettings={setImportSettings}
          onSelectFile={handleImportFile}
          onLoadDemo={handleLoadDemo}
          onBackToStudio={() => setRoute('studio')}
        />
      )}

      {/* Export Modal */}
      {exportTargetClip && (
        <ExportModal
          source={source}
          clip={exportTargetClip}
          captions={captions}
          captionStyle={captionStyle}
          demoImages={demoImages}
          onClose={() => setExportClipId(null)}
          onExportComplete={(record) => {
            setExportRecords((prev) => [record, ...prev]);
            handleUpdateClip(record.clipId, (prev) => ({
              ...prev,
              exportedCount: prev.exportedCount + 1,
            }));
          }}
        />
      )}
    </div>
  );
}
