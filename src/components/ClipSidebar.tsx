import React, { useState } from 'react';
import { Copy, Loader2, Plus, Scissors, Star, Trash2, Wand2 } from 'lucide-react';
import type { ShortClip } from '../types';
import { formatTimecode } from '../lib/audioUtils';

interface ClipSidebarProps {
  clips: ShortClip[];
  activeClipId: string;
  isAnalyzing: boolean;
  canAutoAnalyze: boolean;
  onSelectClip: (id: string) => void;
  onCreateManualClip: () => void;
  onDuplicateClip: (id: string) => void;
  onDeleteClip: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onRunAutoAnalyze: () => void;
}

const MODE_LABELS: Record<ShortClip['framing']['mode'], string> = {
  fill: 'Fill 9:16',
  split: 'Split 2-Up',
  blur: 'Fit + Blur',
};

export const ClipSidebar: React.FC<ClipSidebarProps> = ({
  clips,
  activeClipId,
  isAnalyzing,
  canAutoAnalyze,
  onSelectClip,
  onCreateManualClip,
  onDuplicateClip,
  onDeleteClip,
  onToggleFavorite,
  onRunAutoAnalyze,
}) => {
  const [filter, setFilter] = useState<'all' | 'shorts' | 'starred'>('all');

  const filtered = clips.filter((clip) => {
    const dur = clip.endTime - clip.startTime;
    if (filter === 'shorts') return dur <= 60.1;
    if (filter === 'starred') return clip.favorite;
    return true;
  });

  return (
    <aside className="w-[232px] xl:w-[276px] shrink-0 bg-[#111317] border-r border-white/[0.08] flex flex-col min-h-0">
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-white/[0.07] space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#F5F6F8] tracking-tight">
            Clips <span className="text-[#6E7687] font-mono tabular-nums font-normal ml-1">{clips.length}</span>
          </h2>
          <button
            type="button"
            onClick={onCreateManualClip}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-[#F5F6F8] bg-white/[0.07] hover:bg-white/[0.12] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            New Clip
          </button>
        </div>

        {/* AI Auto-Find Trigger */}
        <button
          type="button"
          onClick={onRunAutoAnalyze}
          disabled={isAnalyzing || !canAutoAnalyze}
          title={
            canAutoAnalyze
              ? 'Analyze source video audio & keyframes to discover viral YouTube Shorts moments'
              : 'Upload a local video file to run AI clip discovery'
          }
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md text-xs font-medium bg-[#1A1E26] hover:bg-[#232833] text-[#F5F6F8] border border-white/[0.08] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
        >
          {isAnalyzing ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF3B30]" />
              Analyzing Video...
            </>
          ) : (
            <>
              <Wand2 className="w-3.5 h-3.5 text-[#FF3B30]" />
              AI Find Clips & Captions
            </>
          )}
        </button>

        {/* Segmented Filter */}
        <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#0B0C0E] rounded-md border border-white/[0.06]">
          {(['all', 'shorts', 'starred'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                filter === tab
                  ? 'bg-[#1D2129] text-[#F5F6F8]'
                  : 'text-[#7C8494] hover:text-[#CBD2DC]'
              }`}
            >
              {tab === 'all' ? 'All' : tab === 'shorts' ? 'Under 60s' : 'Starred'}
            </button>
          ))}
        </div>
      </div>

      {/* Clip List */}
      <div className="flex-1 overflow-y-auto studio-scroll divide-y divide-white/[0.06]">
        {filtered.length === 0 ? (
          <div className="px-5 py-10 text-center space-y-2">
            <Scissors className="w-5 h-5 text-[#5C6473] mx-auto" />
            <p className="text-xs text-[#949BA6]">
              No clips match this filter yet.
            </p>
          </div>
        ) : (
          filtered.map((clip, idx) => {
            const active = clip.id === activeClipId;
            const dur = Math.max(0, clip.endTime - clip.startTime);

            return (
              <div
                key={clip.id}
                onClick={() => onSelectClip(clip.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectClip(clip.id);
                  }
                }}
                className={`group px-4 py-3.5 cursor-pointer transition-colors ${
                  active ? 'bg-[#1B1F27]' : 'hover:bg-white/[0.03]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <h3
                    className={`text-[13px] font-medium leading-snug line-clamp-2 ${
                      active ? 'text-white' : 'text-[#D6DCE5]'
                    }`}
                  >
                    <span className="font-mono text-[11px] text-[#6E7687] mr-1.5 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    {clip.title}
                  </h3>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(clip.id);
                    }}
                    title={clip.favorite ? 'Remove star' : 'Star clip'}
                    className={`p-1 rounded transition-colors shrink-0 ${
                      clip.favorite
                        ? 'text-[#FACC15]'
                        : 'text-[#5C6473] opacity-0 group-hover:opacity-100 hover:text-[#D6DCE5]'
                    }`}
                  >
                    <Star className={`w-3.5 h-3.5 ${clip.favorite ? 'fill-current' : ''}`} />
                  </button>
                </div>

                {/* Unboxed clean metadata line */}
                <div className="mt-1.5 flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-[#8B93A3]">
                  <span className={dur > 60.1 ? 'text-[#F59E0B]' : 'text-[#C6CDD9]'}>
                    {formatTimecode(dur)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {formatTimecode(clip.startTime)}–{formatTimecode(clip.endTime)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-sans text-[#8B93A3]">{MODE_LABELS[clip.framing.mode]}</span>
                </div>

                {clip.hook && (
                  <p className="mt-1.5 text-xs text-[#7C8494] line-clamp-1">
                    “{clip.hook}”
                  </p>
                )}

                <div className="mt-2 flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDuplicateClip(clip.id);
                    }}
                    title="Duplicate clip"
                    className="p-1.5 rounded text-[#8B93A3] hover:text-white hover:bg-white/[0.08] transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  {clips.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteClip(clip.id);
                      }}
                      title="Delete clip"
                      className="p-1.5 rounded text-[#8B93A3] hover:text-[#FF5A52] hover:bg-white/[0.08] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
