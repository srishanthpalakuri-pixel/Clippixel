import React, { useState } from 'react';
import { Download, FileText, Play, Search, Star } from 'lucide-react';
import type { ShortClip, VideoSource } from '../types';
import { formatTimecode } from '../lib/audioUtils';

interface ClipQueueViewProps {
  source: VideoSource;
  clips: ShortClip[];
  onOpenClip: (clipId: string) => void;
  onExportClip: (clipId: string) => void;
  onDownloadSrt: (clipId: string) => void;
  onToggleFavorite: (clipId: string) => void;
}

const MODE_LABELS: Record<ShortClip['framing']['mode'], string> = {
  fill: 'Fill 9:16',
  split: 'Split 2-Up',
  blur: 'Fit + Blur',
};

export const ClipQueueView: React.FC<ClipQueueViewProps> = ({
  source,
  clips,
  onOpenClip,
  onExportClip,
  onDownloadSrt,
  onToggleFavorite,
}) => {
  const [query, setQuery] = useState('');

  const filtered = clips.filter((clip) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      clip.title.toLowerCase().includes(q) ||
      clip.hook.toLowerCase().includes(q) ||
      clip.hashtags.some((h) => h.toLowerCase().includes(q))
    );
  });

  return (
    <div className="flex-1 overflow-y-auto studio-scroll bg-[#0B0C0E]">
      <div className="max-w-[1200px] mx-auto px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
          <div className="space-y-1">
            <h1 className="text-xl font-bold text-[#F5F6F8] tracking-tight">Clip Queue</h1>
            <p className="text-xs text-[#8B93A3]">
              {source.title} · <span className="font-mono tabular-nums">{clips.length}</span> clips extracted
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-[#7C8494] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter clips by title or hashtag..."
              className="w-full pl-9 pr-3 py-2 rounded-md bg-[#121419] border border-white/[0.1] text-xs text-[#F5F6F8] placeholder:text-[#6E7687] focus:outline-none focus:border-[#FF3B30]"
            />
          </div>
        </div>

        <div className="border border-white/[0.08] rounded-lg overflow-hidden bg-[#111317]">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] text-[11px] font-medium text-[#7C8494]">
                  <th className="py-3 px-4 w-10"></th>
                  <th className="py-3 px-4">Clip Title & Hook</th>
                  <th className="py-3 px-4 whitespace-nowrap">Range</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Duration</th>
                  <th className="py-3 px-4 whitespace-nowrap">Framing</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-xs">
                {filtered.map((clip) => {
                  const dur = Math.max(0, clip.endTime - clip.startTime);
                  const overLimit = dur > 60.1;

                  return (
                    <tr
                      key={clip.id}
                      className="hover:bg-white/[0.025] transition-colors"
                    >
                      <td className="py-3.5 px-4 align-top">
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(clip.id)}
                          className={`p-1 rounded transition-colors ${
                            clip.favorite ? 'text-[#FACC15]' : 'text-[#5C6473] hover:text-[#D6DCE5]'
                          }`}
                        >
                          <Star className={`w-4 h-4 ${clip.favorite ? 'fill-current' : ''}`} />
                        </button>
                      </td>
                      <td className="py-3.5 px-4 max-w-md">
                        <div className="font-semibold text-[#F5F6F8]">{clip.title}</div>
                        {clip.hook && (
                          <div className="text-[#8B93A3] mt-1 line-clamp-1">“{clip.hook}”</div>
                        )}
                        {clip.hashtags.length > 0 && (
                          <div className="text-[11px] text-[#6E7687] mt-1">
                            {clip.hashtags.join(' ')}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-[#949BA6] whitespace-nowrap">
                        {formatTimecode(clip.startTime)} – {formatTimecode(clip.endTime)}
                      </td>
                      <td
                        className={`py-3.5 px-4 font-mono tabular-nums text-right whitespace-nowrap ${
                          overLimit ? 'text-[#F59E0B]' : 'text-[#F5F6F8]'
                        }`}
                      >
                        {formatTimecode(dur, true)}
                      </td>
                      <td className="py-3.5 px-4 text-[#CBD2DC] whitespace-nowrap">
                        {MODE_LABELS[clip.framing.mode]}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenClip(clip.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/[0.07] hover:bg-white/[0.12] text-[#F5F6F8] font-medium transition-colors"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => onDownloadSrt(clip.id)}
                            title="Download .SRT subtitles"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white/[0.04] hover:bg-white/[0.1] text-[#CBD2DC] transition-colors"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            SRT
                          </button>
                          <button
                            type="button"
                            onClick={() => onExportClip(clip.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#FF3B30] hover:bg-[#E53228] text-white font-medium transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Download
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-[#8B93A3]">
                      No clips match your search query.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
