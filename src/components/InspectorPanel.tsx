import React, { useState } from 'react';
import {
  Check,
  Columns2,
  Copy,
  Crop,
  Diamond,
  Download,
  Frame,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  CaptionCue,
  CaptionPresetId,
  CaptionStyle,
  FramingConfig,
  FramingMode,
  ShortClip,
} from '../types';
import { formatTimecode } from '../lib/audioUtils';

interface InspectorPanelProps {
  clip: ShortClip;
  captions: CaptionCue[];
  captionStyle: CaptionStyle;
  currentTime: number;
  isAutoFraming: boolean;
  isTranscribing: boolean;
  canTranscribeClip: boolean;
  autoFrameNote: string | null;
  onUpdateClip: (clipId: string, updater: (prev: ShortClip) => ShortClip) => void;
  onUpdateFraming: (updater: (prev: FramingConfig) => FramingConfig) => void;
  onUpdateCaptionStyle: (updater: (prev: CaptionStyle) => CaptionStyle) => void;
  onUpdateCue: (cueId: string, patch: Partial<CaptionCue>) => void;
  onAddCue: () => void;
  onDeleteCue: (cueId: string) => void;
  onSeek: (time: number) => void;
  onRunAutoFrame: () => void;
  onRunTranscribeClip: () => void;
  onDownloadSrt: () => void;
}

const CAPTION_PRESETS: Array<{ id: CaptionPresetId; label: string; desc: string }> = [
  { id: 'creator-bold', label: 'Creator Bold', desc: 'Outlined uppercase + pop highlight' },
  { id: 'clean-box', label: 'Clean Box', desc: 'Matte dark card with spoken highlight' },
  { id: 'karaoke-pop', label: 'Karaoke Pop', desc: 'Vivid highlight pill behind active word' },
  { id: 'editorial', label: 'Editorial', desc: 'Minimal clean prose + accent underline' },
  { id: 'podcast-split', label: 'Podcast Split', desc: 'Mid-frame blocks for 2-up interviews' },
];

const ACCENT_SWATCHES = [
  { label: 'Amber Gold', hex: '#FACC15' },
  { label: 'Signal Red', hex: '#FF3B30' },
  { label: 'Emerald Mint', hex: '#34D399' },
  { label: 'Broadcast Sky', hex: '#38BDF8' },
  { label: 'Pure White', hex: '#FFFFFF' },
];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  clip,
  captions,
  captionStyle,
  currentTime,
  isAutoFraming,
  isTranscribing,
  canTranscribeClip,
  autoFrameNote,
  onUpdateClip,
  onUpdateFraming,
  onUpdateCaptionStyle,
  onUpdateCue,
  onAddCue,
  onDeleteCue,
  onSeek,
  onRunAutoFrame,
  onRunTranscribeClip,
  onDownloadSrt,
}) => {
  const [activeTab, setActiveTab] = useState<'framing' | 'captions' | 'transcript'>('framing');
  const [copiedMeta, setCopiedMeta] = useState(false);

  const clipCues = captions
    .filter((c) => c.end > clip.startTime && c.start < clip.endTime)
    .sort((a, b) => a.start - b.start);

  const handleAddKeyframe = () => {
    const clampedTime = Number(
      Math.max(clip.startTime, Math.min(clip.endTime, currentTime)).toFixed(2)
    );
    onUpdateFraming((prev) => {
      const existing = prev.keyframes.filter((k) => Math.abs(k.time - clampedTime) > 0.25);
      return {
        ...prev,
        keyframes: [
          ...existing,
          {
            id: `kf-${Date.now()}`,
            time: clampedTime,
            panX: prev.panX,
            panY: prev.panY,
            zoom: prev.zoom,
          },
        ].sort((a, b) => a.time - b.time),
      };
    });
  };

  const handleCopyMetadata = () => {
    const text = `${clip.title}\n\n${clip.hashtags.join(' ')}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedMeta(true);
    setTimeout(() => setCopiedMeta(false), 1800);
  };

  return (
    <aside className="w-[288px] xl:w-[336px] shrink-0 bg-[#111317] border-l border-white/[0.08] flex flex-col min-h-0">
      {/* Segmented Inspector Tabs */}
      <div className="p-3 border-b border-white/[0.07]">
        <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#0B0C0E] rounded-md border border-white/[0.06]">
          {(['framing', 'captions', 'transcript'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                activeTab === tab
                  ? 'bg-[#1D2129] text-[#F5F6F8]'
                  : 'text-[#8B93A3] hover:text-[#F5F6F8]'
              }`}
            >
              {tab === 'framing'
                ? 'Framing'
                : tab === 'captions'
                  ? 'Captions'
                  : `Transcript (${clipCues.length})`}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-6">
        {activeTab === 'framing' && (
          <>
            {/* Layout Mode */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#D6DCE5]">Vertical Layout</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateFraming((prev) => ({
                      ...prev,
                      panX: 0,
                      panY: 0,
                      zoom: 1,
                      splitTopPanX: -0.5,
                      splitBottomPanX: 0.5,
                    }))
                  }
                  className="inline-flex items-center gap-1 text-[11px] text-[#8B93A3] hover:text-white transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'fill', label: 'Fill 9:16', Icon: Crop },
                    { id: 'split', label: 'Split 2-Up', Icon: Columns2 },
                    { id: 'blur', label: 'Fit + Blur', Icon: Frame },
                  ] as Array<{ id: FramingMode; label: string; Icon: React.FC<{ className?: string }> }>
                ).map(({ id, label, Icon }) => {
                  const selected = clip.framing.mode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onUpdateFraming((prev) => ({ ...prev, mode: id }))}
                      className={`flex flex-col items-center justify-center gap-1.5 py-2.5 px-2 rounded-md border text-xs font-medium transition-colors whitespace-nowrap ${
                        selected
                          ? 'bg-[#1D222B] border-[#FF3B30] text-white'
                          : 'bg-[#15181E] border-white/[0.07] text-[#949BA6] hover:text-white hover:border-white/[0.16]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* AI Auto-Frame Vision Button */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={onRunAutoFrame}
                disabled={isAutoFraming}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-md text-xs font-medium bg-[#1A1E26] hover:bg-[#232833] text-[#F5F6F8] border border-white/[0.08] disabled:opacity-50 transition-colors"
              >
                {isAutoFraming ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF3B30]" />
                    Detecting Subject Framing...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-[#FF3B30]" />
                    AI Auto-Frame Subject
                  </>
                )}
              </button>
              {autoFrameNote && (
                <p className="text-[11px] text-[#949BA6] leading-relaxed">{autoFrameNote}</p>
              )}
            </div>

            {/* Position & Scale Sliders */}
            <div className="space-y-4 pt-2 border-t border-white/[0.07]">
              {clip.framing.mode === 'split' ? (
                <>
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#949BA6]">Top Speaker Pan</span>
                      <span className="font-mono tabular-nums text-[#F5F6F8]">
                        {Math.round(clip.framing.splitTopPanX * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.02}
                      value={clip.framing.splitTopPanX}
                      onChange={(e) =>
                        onUpdateFraming((prev) => ({
                          ...prev,
                          splitTopPanX: Number(e.target.value),
                        }))
                      }
                      className="w-full studio-slider"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#949BA6]">Bottom Speaker Pan</span>
                      <span className="font-mono tabular-nums text-[#F5F6F8]">
                        {Math.round(clip.framing.splitBottomPanX * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.02}
                      value={clip.framing.splitBottomPanX}
                      onChange={(e) =>
                        onUpdateFraming((prev) => ({
                          ...prev,
                          splitBottomPanX: Number(e.target.value),
                        }))
                      }
                      className="w-full studio-slider"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#949BA6]">Horizontal Pan (X)</span>
                      <span className="font-mono tabular-nums text-[#F5F6F8]">
                        {Math.round(clip.framing.panX * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.02}
                      value={clip.framing.panX}
                      onChange={(e) =>
                        onUpdateFraming((prev) => ({ ...prev, panX: Number(e.target.value) }))
                      }
                      className="w-full studio-slider"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#949BA6]">Vertical Offset (Y)</span>
                      <span className="font-mono tabular-nums text-[#F5F6F8]">
                        {Math.round(clip.framing.panY * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.02}
                      value={clip.framing.panY}
                      onChange={(e) =>
                        onUpdateFraming((prev) => ({ ...prev, panY: Number(e.target.value) }))
                      }
                      className="w-full studio-slider"
                    />
                  </div>
                </>
              )}

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[#949BA6]">Crop Zoom</span>
                  <span className="font-mono tabular-nums text-[#F5F6F8]">
                    {clip.framing.zoom.toFixed(2)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={2.4}
                  step={0.02}
                  value={clip.framing.zoom}
                  onChange={(e) =>
                    onUpdateFraming((prev) => ({ ...prev, zoom: Number(e.target.value) }))
                  }
                  className="w-full studio-slider"
                />
              </div>
            </div>

            {/* Dynamic Camera Keyframes */}
            <div className="space-y-2.5 pt-4 border-t border-white/[0.07]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#D6DCE5]">
                  Camera Keyframes{' '}
                  <span className="font-mono tabular-nums text-[#6E7687] font-normal ml-1">
                    {clip.framing.keyframes.length}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={handleAddKeyframe}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium bg-white/[0.07] hover:bg-white/[0.12] text-[#F5F6F8] transition-colors whitespace-nowrap"
                >
                  <Diamond className="w-3 h-3 text-[#38BDF8]" />
                  Add at {formatTimecode(currentTime, true)}
                </button>
              </div>

              {clip.framing.keyframes.length === 0 ? (
                <p className="text-xs text-[#7C8494] leading-relaxed">
                  No motion keyframes yet. Add keyframes at different timestamps to pan smoothly between speakers.
                </p>
              ) : (
                <div className="divide-y divide-white/[0.06] border border-white/[0.07] rounded-md overflow-hidden">
                  {clip.framing.keyframes.map((kf) => (
                    <div
                      key={kf.id}
                      className="flex items-center justify-between px-3 py-2 bg-[#14171D] text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => onSeek(kf.time)}
                        className="flex items-center gap-2 font-mono tabular-nums text-[#D6DCE5] hover:text-white"
                      >
                        <Diamond className="w-3 h-3 text-[#38BDF8] fill-[#38BDF8]" />
                        <span>{formatTimecode(kf.time, true)}</span>
                        <span className="text-[#7C8494]">
                          X:{Math.round(kf.panX * 100)}% · {kf.zoom.toFixed(1)}×
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateFraming((prev) => ({
                            ...prev,
                            keyframes: prev.keyframes.filter((item) => item.id !== kf.id),
                          }))
                        }
                        title="Remove keyframe"
                        className="p-1 text-[#7C8494] hover:text-[#FF5A52]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {activeTab === 'captions' && (
          <>
            {/* Master Toggle */}
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-[#F5F6F8]">Burn-In Captions</div>
                <div className="text-[11px] text-[#8B93A3]">Animated word-synced Shorts text</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={captionStyle.enabled}
                onClick={() =>
                  onUpdateCaptionStyle((prev) => ({ ...prev, enabled: !prev.enabled }))
                }
                className={`w-10 h-5 rounded-full transition-colors p-0.5 ${
                  captionStyle.enabled ? 'bg-[#FF3B30]' : 'bg-white/[0.14]'
                }`}
              >
                <div
                  className={`w-4 h-4 rounded-full bg-white transition-transform ${
                    captionStyle.enabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Style Presets */}
            <div className="space-y-2 pt-2 border-t border-white/[0.07]">
              <span className="text-xs font-semibold text-[#D6DCE5]">Caption Style</span>
              <div className="space-y-1.5">
                {CAPTION_PRESETS.map((preset) => {
                  const selected = captionStyle.preset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        onUpdateCaptionStyle((prev) => ({
                          ...prev,
                          preset: preset.id,
                          positionY: preset.id === 'podcast-split' ? 0.5 : prev.positionY,
                        }))
                      }
                      className={`w-full text-left px-3 py-2.5 rounded-md border transition-colors ${
                        selected
                          ? 'bg-[#1D222B] border-[#FF3B30]'
                          : 'bg-[#15181E] border-white/[0.07] hover:border-white/[0.15]'
                      }`}
                    >
                      <div className="text-xs font-medium text-[#F5F6F8]">{preset.label}</div>
                      <div className="text-[11px] text-[#8B93A3] mt-0.5">{preset.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Word Highlight Color */}
            <div className="space-y-2 pt-2 border-t border-white/[0.07]">
              <span className="text-xs font-semibold text-[#D6DCE5]">Active Word Highlight</span>
              <div className="flex items-center gap-2.5">
                {ACCENT_SWATCHES.map((swatch) => {
                  const selected = captionStyle.accentColor.toLowerCase() === swatch.hex.toLowerCase();
                  return (
                    <button
                      key={swatch.hex}
                      type="button"
                      title={swatch.label}
                      onClick={() =>
                        onUpdateCaptionStyle((prev) => ({ ...prev, accentColor: swatch.hex }))
                      }
                      className={`w-7 h-7 rounded-full border-2 transition-transform ${
                        selected ? 'border-white scale-110' : 'border-transparent hover:scale-105'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Typography & Placement Sliders */}
            <div className="space-y-4 pt-2 border-t border-white/[0.07]">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[#949BA6]">Text Size</span>
                  <span className="font-mono tabular-nums text-[#F5F6F8]">
                    {Math.round(captionStyle.fontSize * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.72}
                  max={1.4}
                  step={0.04}
                  value={captionStyle.fontSize}
                  onChange={(e) =>
                    onUpdateCaptionStyle((prev) => ({ ...prev, fontSize: Number(e.target.value) }))
                  }
                  className="w-full studio-slider"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[#949BA6]">Vertical Position</span>
                  <span className="font-mono tabular-nums text-[#F5F6F8]">
                    {Math.round(captionStyle.positionY * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={0.82}
                  step={0.02}
                  value={captionStyle.positionY}
                  onChange={(e) =>
                    onUpdateCaptionStyle((prev) => ({ ...prev, positionY: Number(e.target.value) }))
                  }
                  className="w-full studio-slider"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[#949BA6]">Words per Line</span>
                  <span className="font-mono tabular-nums text-[#F5F6F8]">
                    {captionStyle.maxWordsPerLine}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[2, 3, 4, 5].map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() =>
                        onUpdateCaptionStyle((prev) => ({ ...prev, maxWordsPerLine: count }))
                      }
                      className={`py-1.5 rounded text-xs font-mono tabular-nums border transition-colors ${
                        captionStyle.maxWordsPerLine === count
                          ? 'bg-[#1D222B] border-[#FF3B30] text-white'
                          : 'bg-[#15181E] border-white/[0.07] text-[#949BA6] hover:text-white'
                      }`}
                    >
                      {count}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateCaptionStyle((prev) => ({ ...prev, uppercase: !prev.uppercase }))
                  }
                  className={`py-2 px-3 rounded-md border text-xs font-medium transition-colors ${
                    captionStyle.uppercase
                      ? 'bg-[#1D222B] border-white/25 text-white'
                      : 'bg-[#15181E] border-white/[0.07] text-[#8B93A3]'
                  }`}
                >
                  Uppercase: {captionStyle.uppercase ? 'On' : 'Off'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateCaptionStyle((prev) => ({ ...prev, outline: !prev.outline }))
                  }
                  className={`py-2 px-3 rounded-md border text-xs font-medium transition-colors ${
                    captionStyle.outline
                      ? 'bg-[#1D222B] border-white/25 text-white'
                      : 'bg-[#15181E] border-white/[0.07] text-[#8B93A3]'
                  }`}
                >
                  Outline: {captionStyle.outline ? 'On' : 'Off'}
                </button>
              </div>
            </div>
          </>
        )}

        {activeTab === 'transcript' && (
          <>
            {/* Clip Title & YouTube Metadata */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#D6DCE5]">
                YouTube Short Title
              </label>
              <input
                type="text"
                value={clip.title}
                onChange={(e) =>
                  onUpdateClip(clip.id, (prev) => ({ ...prev, title: e.target.value }))
                }
                className="w-full px-3 py-2 rounded-md bg-[#0B0C0E] border border-white/[0.1] text-xs text-[#F5F6F8] focus:outline-none focus:border-[#FF3B30]"
              />
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-[11px] text-[#7C8494] truncate">
                  {clip.hashtags.join(' ')}
                </span>
                <button
                  type="button"
                  onClick={handleCopyMetadata}
                  className="inline-flex items-center gap-1 text-[11px] text-[#CBD2DC] hover:text-white whitespace-nowrap shrink-0"
                >
                  {copiedMeta ? <Check className="w-3 h-3 text-[#4ADE80]" /> : <Copy className="w-3 h-3" />}
                  {copiedMeta ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            {/* Caption Actions */}
            <div className="flex items-center gap-2 pt-2 border-t border-white/[0.07]">
              <button
                type="button"
                onClick={onRunTranscribeClip}
                disabled={isTranscribing || !canTranscribeClip}
                title={
                  canTranscribeClip
                    ? 'Transcribe this exact clip segment with word-level timing'
                    : 'Upload a video file with audio to transcribe'
                }
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium bg-[#1A1E26] hover:bg-[#232833] text-[#F5F6F8] border border-white/[0.08] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                {isTranscribing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF3B30]" />
                    Transcribing...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-[#FF3B30]" />
                    Auto-Caption Clip
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onAddCue}
                title="Add caption cue at playhead"
                className="p-2 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-[#F5F6F8] transition-colors"
              >
                <Plus className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onDownloadSrt}
                title="Download .SRT subtitle file"
                className="p-2 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-[#F5F6F8] transition-colors"
              >
                <Download className="w-4 h-4" />
              </button>
            </div>

            {/* Cue Editor List */}
            <div className="space-y-2">
              {clipCues.length === 0 ? (
                <div className="py-8 text-center space-y-2 border border-dashed border-white/[0.1] rounded-md px-4">
                  <p className="text-xs text-[#949BA6]">
                    No caption cues in this clip range yet.
                  </p>
                  <button
                    type="button"
                    onClick={onAddCue}
                    className="text-xs font-medium text-[#FF6B63] hover:underline"
                  >
                    Add first caption cue
                  </button>
                </div>
              ) : (
                clipCues.map((cue) => {
                  const isActive = currentTime >= cue.start && currentTime <= cue.end;
                  return (
                    <div
                      key={cue.id}
                      className={`p-2.5 rounded-md border transition-colors space-y-1.5 ${
                        isActive
                          ? 'bg-[#1B1F28] border-[#FF3B30]/70'
                          : 'bg-[#14171D] border-white/[0.06]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSeek(cue.start)}
                          className="font-mono text-[11px] tabular-nums text-[#8B93A3] hover:text-white"
                        >
                          {formatTimecode(cue.start, true)} → {formatTimecode(cue.end, true)}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCue(cue.id)}
                          title="Delete caption cue"
                          className="text-[#6E7687] hover:text-[#FF5A52] p-0.5"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        value={cue.text}
                        onChange={(e) => onUpdateCue(cue.id, { text: e.target.value, words: undefined })}
                        className="w-full bg-[#0B0C0E] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs text-[#F5F6F8] resize-none focus:outline-none focus:border-[#FF3B30]"
                      />
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </aside>
  );
};
