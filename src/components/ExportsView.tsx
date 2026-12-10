import React from 'react';
import { CheckCircle2, Download, Film, Trash2 } from 'lucide-react';
import type { ExportRecord } from '../types';
import { formatTimecode } from '../lib/audioUtils';

interface ExportsViewProps {
  records: ExportRecord[];
  onClearHistory: () => void;
  onGoToStudio: () => void;
  onReExportClip: (clipId: string) => void;
}

export const ExportsView: React.FC<ExportsViewProps> = ({
  records,
  onClearHistory,
  onGoToStudio,
  onReExportClip,
}) => {
  return (
    <div className="flex-1 overflow-y-auto studio-scroll bg-[#0B0C0E]">
      <div className="max-w-[1040px] mx-auto px-8 py-8 space-y-6">
        <div className="flex items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
          <div className="space-y-1">
            <h1 className="text-xl font-bold text-[#F5F6F8] tracking-tight">Downloads & Exports</h1>
            <p className="text-xs text-[#8B93A3]">
              Vertical 9:16 YouTube Shorts rendered from this workspace
            </p>
          </div>
          {records.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs text-[#949BA6] hover:text-white bg-white/[0.05] hover:bg-white/[0.1] transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear History
            </button>
          )}
        </div>

        {records.length === 0 ? (
          <div className="border border-white/[0.08] rounded-xl bg-[#111317] py-16 px-6 text-center space-y-3">
            <Film className="w-6 h-6 text-[#6E7687] mx-auto" />
            <h2 className="text-sm font-semibold text-[#F5F6F8]">No Shorts downloaded yet</h2>
            <p className="text-xs text-[#8B93A3] max-w-sm mx-auto">
              Select any clip in the Studio and click Download Short to render a 9:16 vertical video file with burned-in captions.
            </p>
            <button
              type="button"
              onClick={onGoToStudio}
              className="mt-2 px-4 py-2 rounded-md text-xs font-semibold bg-[#FF3B30] hover:bg-[#E53228] text-white transition-colors"
            >
              Open Studio
            </button>
          </div>
        ) : (
          <div className="border border-white/[0.08] rounded-lg overflow-hidden bg-[#111317]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] text-[11px] font-medium text-[#7C8494]">
                  <th className="py-3 px-4">Clip Title</th>
                  <th className="py-3 px-4">Resolution</th>
                  <th className="py-3 px-4">Format</th>
                  <th className="py-3 px-4 text-right">Duration</th>
                  <th className="py-3 px-4 text-right">Exported</th>
                  <th className="py-3 px-4 text-right">Download</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-xs">
                {records.map((rec) => (
                  <tr key={rec.id} className="hover:bg-white/[0.025]">
                    <td className="py-3.5 px-4 font-medium text-[#F5F6F8]">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />
                        <span>{rec.clipTitle}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-[#CBD2DC]">
                      {rec.resolution}
                    </td>
                    <td className="py-3.5 px-4 font-mono uppercase text-[#949BA6]">
                      {rec.format}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-right text-[#F5F6F8]">
                      {formatTimecode(rec.duration, true)}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-right text-[#8B93A3]">
                      {new Date(rec.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      {rec.blobUrl ? (
                        <a
                          href={rec.blobUrl}
                          download={rec.filename || `youtube-short.${rec.format}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#FF3B30] hover:bg-[#E53228] text-white font-medium transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onReExportClip(rec.clipId)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-[#F5F6F8] font-medium transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Re-render
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
