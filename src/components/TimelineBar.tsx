import React, { useRef } from 'react';
import { AlertTriangle, CheckCircle2, Diamond } from 'lucide-react';
import type { CaptionCue, ShortClip, VideoSource } from '../types';
import { formatTimecode } from '../lib/audioUtils';

interface TimelineBarProps {
  source: VideoSource;
  clips: ShortClip[];
  activeClip: ShortClip;
  captions: CaptionCue[];
  currentTime: number;
  onSeek: (time: number) => void;
  onSelectClip: (clipId: string) => void;
  onTrimClip: (clipId: string, startTime: number, endTime: number) => void;
}

export const TimelineBar: React.FC<TimelineBarProps> = ({
  source,
  clips,
  activeClip,
  captions,
  currentTime,
  onSeek,
  onSelectClip,
  onTrimClip,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragModeRef = useRef<'scrub' | 'start' | 'end' | null>(null);

  const duration = Math.max(1, source.duration);

  const clientXToTime = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Number((ratio * duration).toFixed(2));
  };

  const handlePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    mode: 'scrub' | 'start' | 'end'
  ) => {
    e.stopPropagation();
    dragModeRef.current = mode;
    e.currentTarget.setPointerCapture(e.pointerId);

    const t = clientXToTime(e.clientX);
    if (mode === 'scrub') {
      onSeek(t);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragModeRef.current) return;
    const t = clientXToTime(e.clientX);
    const minLen = 3;

    if (dragModeRef.current === 'scrub') {
      onSeek(t);
    } else if (dragModeRef.current === 'start') {
      const nextStart = Math.max(0, Math.min(activeClip.endTime - minLen, t));
      onTrimClip(activeClip.id, nextStart, activeClip.endTime);
      onSeek(nextStart);
    } else if (dragModeRef.current === 'end') {
      const nextEnd = Math.min(duration, Math.max(activeClip.startTime + minLen, t));
      onTrimClip(activeClip.id, activeClip.startTime, nextEnd);
      onSeek(Math.max(activeClip.startTime, nextEnd - 0.5));
    }
  };

  const handlePointerUp = () => {
    dragModeRef.current = null;
  };

  const clipDuration = Math.max(0, activeClip.endTime - activeClip.startTime);
  const fitsShorts = clipDuration <= 60.1;

  const startPct = (activeClip.startTime / duration) * 100;
  const endPct = (activeClip.endTime / duration) * 100;
  const playheadPct = (Math.max(0, Math.min(duration, currentTime)) / duration) * 100;

  // Generate 7 ruler ticks
  const ticks = Array.from({ length: 7 }, (_, i) => (duration * i) / 6);

  return (
    <div className="h-[172px] shrink-0 bg-[#111317] border-t border-white/[0.08] flex flex-col select-none">
      {/* Timeline header metrics */}
      <div className="flex items-center justify-between gap-4 px-5 py-2 border-b border-white/[0.06] text-xs">
        <div className="flex items-center gap-4 font-mono tabular-nums text-[#949BA6]">
          <span>
            In <strong className="text-[#F5F6F8] font-medium ml-1">{formatTimecode(activeClip.startTime, true)}</strong>
          </span>
          <span className="text-[#3C424F]" aria-hidden="true">/</span>
          <span>
            Out <strong className="text-[#F5F6F8] font-medium ml-1">{formatTimecode(activeClip.endTime, true)}</strong>
          </span>
          <span className="text-[#3C424F]" aria-hidden="true">/</span>
          <span>
            Clip <strong className="text-[#F5F6F8] font-medium ml-1">{formatTimecode(clipDuration, true)}</strong>
          </span>
          <span className="text-[#3C424F]" aria-hidden="true">/</span>
          <span>
            Source <span className="ml-1">{formatTimecode(duration)}</span>
          </span>
        </div>

        <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
          {fitsShorts ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-[#4ADE80]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Ready for YouTube Shorts
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs text-[#F59E0B]">
              <AlertTriangle className="w-3.5 h-3.5" />
              Over 60s — trim handles to fit Shorts
            </span>
          )}
        </div>
      </div>

      {/* Main interactive track */}
      <div className="flex-1 px-5 py-2.5 flex flex-col justify-between relative">
        {/* Timecode Ruler */}
        <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-[#636B7B] mb-1">
          {ticks.map((t, idx) => (
            <span key={idx}>{formatTimecode(t)}</span>
          ))}
        </div>

        {/* Waveform + Clip Region Track */}
        <div
          ref={trackRef}
          onPointerDown={(e) => handlePointerDown(e, 'scrub')}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="relative flex-1 bg-[#161920] rounded-md border border-white/[0.06] cursor-crosshair overflow-visible"
        >
          {/* Audio Waveform Bars */}
          <div className="absolute inset-x-0 top-2 bottom-5 flex items-center gap-[2px] px-1 pointer-events-none">
            {source.waveform.map((amp, idx) => {
              const barTime = (idx / Math.max(1, source.waveform.length)) * duration;
              const insideActive = barTime >= activeClip.startTime && barTime <= activeClip.endTime;
              return (
                <div
                  key={idx}
                  className="flex-1 rounded-full transition-colors"
                  style={{
                    height: `${Math.max(12, Math.round(amp * 92))}%`,
                    backgroundColor: insideActive
                      ? 'rgba(245, 246, 248, 0.52)'
                      : 'rgba(148, 155, 166, 0.2)',
                  }}
                />
              );
            })}
          </div>

          {/* Other discovered clips markers */}
          {clips
            .filter((c) => c.id !== activeClip.id)
            .map((clip) => {
              const left = (clip.startTime / duration) * 100;
              const width = Math.max(1.2, ((clip.endTime - clip.startTime) / duration) * 100);
              return (
                <button
                  key={clip.id}
                  type="button"
                  title={`Switch to: ${clip.title}`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectClip(clip.id);
                  }}
                  style={{ left: `${left}%`, width: `${width}%` }}
                  className="absolute top-0 bottom-5 bg-white/[0.04] hover:bg-white/[0.1] border-x border-white/[0.12] transition-colors"
                />
              );
            })}

          {/* Active Clip Selection Box + Trim Handles */}
          <div
            style={{
              left: `${startPct}%`,
              width: `${Math.max(1, endPct - startPct)}%`,
            }}
            className="absolute top-0 bottom-5 bg-[#FF3B30]/[0.14] border-y-2 border-[#FF3B30] pointer-events-none"
          >
            {/* Left (In) Trim Handle */}
            <div
              onPointerDown={(e) => handlePointerDown(e, 'start')}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              title="Drag to trim clip start"
              className="pointer-events-auto absolute -left-2 top-0 bottom-0 w-3.5 bg-[#FF3B30] rounded-l cursor-ew-resize flex items-center justify-center hover:brightness-110"
            >
              <div className="w-[2px] h-5 bg-white/90 rounded-full" />
            </div>

            {/* Right (Out) Trim Handle */}
            <div
              onPointerDown={(e) => handlePointerDown(e, 'end')}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              title="Drag to trim clip end"
              className="pointer-events-auto absolute -right-2 top-0 bottom-0 w-3.5 bg-[#FF3B30] rounded-r cursor-ew-resize flex items-center justify-center hover:brightness-110"
            >
              <div className="w-[2px] h-5 bg-white/90 rounded-full" />
            </div>
          </div>

          {/* Caption Cues Sub-Track */}
          <div className="absolute inset-x-0 bottom-0 h-5 border-t border-white/[0.06] bg-[#0F1115] pointer-events-none overflow-hidden rounded-b-md">
            {captions.map((cue) => {
              const left = (cue.start / duration) * 100;
              const width = Math.max(0.4, ((cue.end - cue.start) / duration) * 100);
              const insideActive = cue.end > activeClip.startTime && cue.start < activeClip.endTime;
              return (
                <div
                  key={cue.id}
                  style={{ left: `${left}%`, width: `${width}%` }}
                  className={`absolute top-1 bottom-1 rounded-[2px] ${
                    insideActive ? 'bg-[#FACC15]/75' : 'bg-white/15'
                  }`}
                />
              );
            })}
          </div>

          {/* Framing Keyframe Diamonds */}
          {activeClip.framing.keyframes.map((kf) => {
            const left = (kf.time / duration) * 100;
            return (
              <button
                key={kf.id}
                type="button"
                title={`Framing keyframe at ${formatTimecode(kf.time, true)}`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onSeek(kf.time);
                }}
                style={{ left: `${left}%` }}
                className="absolute top-1.5 -translate-x-1/2 text-[#38BDF8] hover:scale-125 transition-transform z-10"
              >
                <Diamond className="w-3 h-3 fill-[#38BDF8]" />
              </button>
            );
          })}

          {/* Playhead Needle */}
          <div
            style={{ left: `${playheadPct}%` }}
            className="absolute -top-1.5 bottom-0 w-[2px] bg-[#F5F6F8] pointer-events-none z-20"
          >
            <div className="w-2.5 h-2.5 -ml-[4px] bg-[#F5F6F8] rotate-45 rounded-[1px]" />
          </div>
        </div>
      </div>
    </div>
  );
};
