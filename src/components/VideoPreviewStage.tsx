import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Maximize2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  Shield,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { CaptionCue, CaptionStyle, FramingConfig, ShortClip, VideoSource } from '../types';
import {
  computeCropRect,
  evaluateFramingAtTime,
  renderVerticalFrame,
} from '../lib/captionRenderer';
import { formatTimecode } from '../lib/audioUtils';

interface VideoPreviewStageProps {
  source: VideoSource;
  clip: ShortClip;
  captions: CaptionCue[];
  captionStyle: CaptionStyle;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  demoImages: Record<string, HTMLImageElement>;
  currentTime: number;
  isPlaying: boolean;
  isMuted: boolean;
  loopClip: boolean;
  showSafeZones: boolean;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onToggleMute: () => void;
  onToggleLoop: () => void;
  onToggleSafeZones: () => void;
  onUpdateFraming: (updater: (prev: FramingConfig) => FramingConfig) => void;
  onOpenExport: () => void;
}

export const VideoPreviewStage: React.FC<VideoPreviewStageProps> = ({
  source,
  clip,
  captions,
  captionStyle,
  videoRef,
  demoImages,
  currentTime,
  isPlaying,
  isMuted,
  loopClip,
  showSafeZones,
  onTogglePlay,
  onSeek,
  onToggleMute,
  onToggleLoop,
  onToggleSafeZones,
  onUpdateFraming,
  onOpenExport,
}) => {
  const [viewMode, setViewMode] = useState<'vertical' | 'source'>('vertical');
  const verticalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragTargetRef = useRef<'main' | 'top' | 'bottom' | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; startPanX: number; startPanY: number }>({
    x: 0,
    y: 0,
    startPanX: 0,
    startPanY: 0,
  });

  // Render live canvas loop
  useEffect(() => {
    let rafId = 0;

    const draw = () => {
      const time =
        source.kind === 'file' && videoRef.current
          ? videoRef.current.currentTime
          : currentTime;

      let media: CanvasImageSource | null = null;
      let srcW = source.width || 1920;
      let srcH = source.height || 1080;
      let drift = 0;

      if (source.kind === 'file' && videoRef.current && videoRef.current.readyState >= 2) {
        media = videoRef.current;
        srcW = videoRef.current.videoWidth || srcW;
        srcH = videoRef.current.videoHeight || srcH;
      } else if (source.kind === 'demo' && source.demoScenes) {
        const scene =
          source.demoScenes.find((s) => time >= s.startTime && time <= s.endTime) ??
          source.demoScenes[0];
        const img = scene ? demoImages[scene.imageSrc] : undefined;
        if (img && img.complete && img.naturalWidth > 0) {
          media = img;
          srcW = img.naturalWidth;
          srcH = img.naturalHeight;
        }
        drift = scene ? Math.sin((time - scene.startTime) * 0.45) * scene.panDrift : 0;
      }

      const activeCue = captions.find((c) => time >= c.start && time <= c.end);

      if (viewMode === 'vertical' && verticalCanvasRef.current) {
        const canvas = verticalCanvasRef.current;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          renderVerticalFrame({
            ctx,
            media,
            srcW,
            srcH,
            outW: canvas.width,
            outH: canvas.height,
            framing: clip.framing,
            currentTime: time,
            activeCue,
            captionStyle,
            showSafeZones,
            subtleMotionOffset: drift,
          });
        }
      }

      if (viewMode === 'source' && sourceCanvasRef.current) {
        const canvas = sourceCanvasRef.current;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#07080A';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          if (media && srcW > 0 && srcH > 0) {
            ctx.drawImage(media, 0, 0, srcW, srcH, 0, 0, canvas.width, canvas.height);
          }

          // Dim exterior outside crop box(es)
          const evaluated = evaluateFramingAtTime(clip.framing, time);
          const scaleX = canvas.width / Math.max(1, srcW);
          const scaleY = canvas.height / Math.max(1, srcH);

          if (clip.framing.mode === 'fill') {
            const crop = computeCropRect(
              srcW,
              srcH,
              9 / 16,
              evaluated.panX,
              evaluated.panY,
              evaluated.zoom
            );
            const rx = crop.sx * scaleX;
            const ry = crop.sy * scaleY;
            const rw = crop.sw * scaleX;
            const rh = crop.sh * scaleY;

            ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
            ctx.fillRect(0, 0, canvas.width, ry);
            ctx.fillRect(0, ry + rh, canvas.width, canvas.height - (ry + rh));
            ctx.fillRect(0, ry, rx, rh);
            ctx.fillRect(rx + rw, ry, canvas.width - (rx + rw), rh);

            ctx.strokeStyle = '#FF3B30';
            ctx.lineWidth = 2.5;
            ctx.strokeRect(rx, ry, rw, rh);

            // Center crosshair
            ctx.strokeStyle = 'rgba(255,255,255,0.45)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(rx + rw / 2 - 8, ry + rh / 2);
            ctx.lineTo(rx + rw / 2 + 8, ry + rh / 2);
            ctx.moveTo(rx + rw / 2, ry + rh / 2 - 8);
            ctx.lineTo(rx + rw / 2, ry + rh / 2 + 8);
            ctx.stroke();

            ctx.fillStyle = '#FF3B30';
            ctx.fillRect(rx, Math.max(0, ry - 22), 92, 22);
            ctx.fillStyle = '#FFFFFF';
            ctx.font = '600 11px "JetBrains Mono", monospace';
            ctx.fillText('9:16 CROP', rx + 10, Math.max(14, ry - 7));
          } else if (clip.framing.mode === 'split') {
            const halfAspect = 9 / 8;
            const zoom = Math.max(1.12, evaluated.zoom);
            const topCrop = computeCropRect(
              srcW,
              srcH,
              halfAspect,
              clip.framing.splitTopPanX,
              evaluated.panY,
              zoom
            );
            const botCrop = computeCropRect(
              srcW,
              srcH,
              halfAspect,
              clip.framing.splitBottomPanX,
              evaluated.panY,
              zoom
            );

            ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            const drawSplitBox = (
              crop: { sx: number; sy: number; sw: number; sh: number },
              color: string,
              label: string
            ) => {
              const rx = crop.sx * scaleX;
              const ry = crop.sy * scaleY;
              const rw = crop.sw * scaleX;
              const rh = crop.sh * scaleY;
              if (media) {
                ctx.drawImage(media, crop.sx, crop.sy, crop.sw, crop.sh, rx, ry, rw, rh);
              }
              ctx.strokeStyle = color;
              ctx.lineWidth = 2.5;
              ctx.strokeRect(rx, ry, rw, rh);
              ctx.fillStyle = color;
              ctx.fillRect(rx, Math.max(0, ry), 96, 22);
              ctx.fillStyle = '#0B0C0E';
              ctx.font = '700 11px "JetBrains Mono", monospace';
              ctx.fillText(label, rx + 8, Math.max(15, ry + 15));
            };

            drawSplitBox(topCrop, '#FACC15', 'TOP FRAME');
            drawSplitBox(botCrop, '#38BDF8', 'BOTTOM FRAME');
          } else {
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
            ctx.setLineDash([6, 6]);
            ctx.lineWidth = 2;
            ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
            ctx.setLineDash([]);
          }
        }
      }

      if (isPlaying) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();

    const vid = videoRef.current;
    const handleRedraw = () => draw();
    if (source.kind === 'file' && vid) {
      vid.addEventListener('loadeddata', handleRedraw);
      vid.addEventListener('seeked', handleRedraw);
    }

    return () => {
      cancelAnimationFrame(rafId);
      if (vid) {
        vid.removeEventListener('loadeddata', handleRedraw);
        vid.removeEventListener('seeked', handleRedraw);
      }
    };
  }, [
    source,
    clip,
    captions,
    captionStyle,
    videoRef,
    demoImages,
    currentTime,
    isPlaying,
    showSafeZones,
    viewMode,
  ]);

  // Dragging crop box directly on 16:9 Source monitor
  const handleSourcePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sourceCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;

    if (clip.framing.mode === 'split') {
      const topNorm = (clip.framing.splitTopPanX + 1) / 2;
      const botNorm = (clip.framing.splitBottomPanX + 1) / 2;
      const target = Math.abs(relX - topNorm) <= Math.abs(relX - botNorm) ? 'top' : 'bottom';
      dragTargetRef.current = target;
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        startPanX: target === 'top' ? clip.framing.splitTopPanX : clip.framing.splitBottomPanX,
        startPanY: clip.framing.panY,
      };
    } else {
      dragTargetRef.current = 'main';
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        startPanX: clip.framing.panX,
        startPanY: clip.framing.panY,
      };
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleSourcePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragTargetRef.current || !sourceCanvasRef.current) return;
    const rect = sourceCanvasRef.current.getBoundingClientRect();
    const dx = ((e.clientX - dragStartRef.current.x) / rect.width) * 2.4;
    const dy = ((e.clientY - dragStartRef.current.y) / rect.height) * 2.0;

    const nextPanX = Math.max(-1, Math.min(1, Number((dragStartRef.current.startPanX + dx).toFixed(3))));
    const nextPanY = Math.max(-1, Math.min(1, Number((dragStartRef.current.startPanY + dy).toFixed(3))));

    const target = dragTargetRef.current;
    onUpdateFraming((prev) => {
      if (target === 'top') return { ...prev, splitTopPanX: nextPanX };
      if (target === 'bottom') return { ...prev, splitBottomPanX: nextPanX };
      return { ...prev, panX: nextPanX, panY: nextPanY };
    });
  };

  const handleSourcePointerUp = () => {
    dragTargetRef.current = null;
  };

  const clipDuration = Math.max(0.1, clip.endTime - clip.startTime);
  const clipElapsed = Math.max(0, Math.min(clipDuration, currentTime - clip.startTime));

  return (
    <div className="flex flex-col flex-1 min-w-0 bg-[#0B0C0E] select-none">
      {/* Stage sub-header */}
      <div className="flex items-center justify-between gap-4 px-5 py-2.5 border-b border-white/[0.07]">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xs font-medium text-[#949BA6] truncate">
            {clip.title}
          </span>
          <span className="text-[#4B5262]" aria-hidden="true">·</span>
          <span className="font-mono text-xs tabular-nums text-[#7C8494] whitespace-nowrap shrink-0">
            {source.width}×{source.height} → 1080×1920
          </span>
        </div>

        <div className="flex items-center gap-1 p-0.5 bg-[#131519] border border-white/[0.07] rounded-md shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('vertical')}
            className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              viewMode === 'vertical'
                ? 'bg-[#232730] text-[#F5F6F8]'
                : 'text-[#949BA6] hover:text-[#F5F6F8]'
            }`}
          >
            9:16 Vertical
          </button>
          <button
            type="button"
            onClick={() => setViewMode('source')}
            className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              viewMode === 'source'
                ? 'bg-[#232730] text-[#F5F6F8]'
                : 'text-[#949BA6] hover:text-[#F5F6F8]'
            }`}
          >
            16:9 Source Crop
          </button>
        </div>
      </div>

      {/* Main Preview Canvas Area */}
      <div className="flex-1 flex items-center justify-center p-4 min-h-0 overflow-hidden relative">
        {viewMode === 'vertical' ? (
          <div className="relative h-full max-h-[540px] aspect-[9/16] rounded-xl overflow-hidden border border-white/[0.1] bg-black shadow-2xl">
            <canvas
              ref={verticalCanvasRef}
              width={540}
              height={960}
              onClick={onTogglePlay}
              className="w-full h-full object-contain cursor-pointer block"
            />
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2.5 w-full max-w-[760px]">
            <div className="w-full aspect-video rounded-lg overflow-hidden border border-white/[0.1] bg-black shadow-2xl">
              <canvas
                ref={sourceCanvasRef}
                width={960}
                height={540}
                onPointerDown={handleSourcePointerDown}
                onPointerMove={handleSourcePointerMove}
                onPointerUp={handleSourcePointerUp}
                onPointerCancel={handleSourcePointerUp}
                className="w-full h-full block cursor-grab active:cursor-grabbing"
              />
            </div>
            <p className="text-xs text-[#949BA6]">
              Drag horizontally inside the 16:9 frame to reposition the{' '}
              {clip.framing.mode === 'split' ? 'Top or Bottom speaker crop' : '9:16 vertical crop'}.
            </p>
          </div>
        )}
      </div>

      {/* Transport Controls */}
      <div className="flex items-center justify-between gap-4 px-5 py-2.5 border-t border-white/[0.07] bg-[#101216]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onSeek(Math.max(clip.startTime, currentTime - 3))}
            title="Back 3 seconds"
            className="p-2 rounded-md text-[#949BA6] hover:text-[#F5F6F8] hover:bg-white/[0.06] transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            className="flex items-center justify-center w-9 h-9 rounded-md bg-[#F5F6F8] text-[#0B0C0E] hover:bg-white transition-colors"
          >
            {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
          </button>

          <button
            type="button"
            onClick={() => onSeek(Math.min(clip.endTime, currentTime + 3))}
            title="Forward 3 seconds"
            className="p-2 rounded-md text-[#949BA6] hover:text-[#F5F6F8] hover:bg-white/[0.06] transition-colors"
          >
            <RotateCw className="w-4 h-4" />
          </button>

          <div className="ml-2 font-mono text-xs tabular-nums text-[#F5F6F8] whitespace-nowrap">
            <span>{formatTimecode(clipElapsed, true)}</span>
            <span className="text-[#5C6473] mx-1.5">/</span>
            <span className="text-[#949BA6]">{formatTimecode(clipDuration, true)}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleLoop}
            title="Loop active clip"
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              loopClip
                ? 'bg-white/[0.1] text-[#F5F6F8]'
                : 'text-[#949BA6] hover:text-[#F5F6F8] hover:bg-white/[0.05]'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
            Loop
          </button>

          <button
            type="button"
            onClick={onToggleSafeZones}
            title="Toggle YouTube Shorts UI safe zone overlay"
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              showSafeZones
                ? 'bg-[#FF3B30]/20 text-[#FF6B63]'
                : 'text-[#949BA6] hover:text-[#F5F6F8] hover:bg-white/[0.05]'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            Safe Zones
          </button>

          <button
            type="button"
            onClick={() => setViewMode((v) => (v === 'vertical' ? 'source' : 'vertical'))}
            title="Switch between 9:16 vertical and 16:9 crop monitor"
            className="p-2 rounded-md text-[#949BA6] hover:text-[#F5F6F8] hover:bg-white/[0.06] transition-colors"
          >
            <Maximize2 className="w-4 h-4" />
          </button>

          {source.kind === 'file' && (
            <button
              type="button"
              onClick={onToggleMute}
              title={isMuted ? 'Unmute' : 'Mute'}
              className="p-2 rounded-md text-[#949BA6] hover:text-[#F5F6F8] hover:bg-white/[0.06] transition-colors"
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenExport}
            className="ml-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-[#FF3B30] hover:bg-[#E53228] text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download
          </button>
        </div>
      </div>
    </div>
  );
};
