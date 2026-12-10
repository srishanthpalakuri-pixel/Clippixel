import React, { useRef, useState } from 'react';
import { CheckCircle2, Download, FileText, Loader2, X } from 'lucide-react';
import type { CaptionCue, CaptionStyle, ExportRecord, ShortClip, VideoSource } from '../types';
import { exportVerticalClip, triggerFileDownload, type ExportResult } from '../lib/videoExporter';
import { formatTimecode, generateSrt } from '../lib/audioUtils';

interface ExportModalProps {
  source: VideoSource;
  clip: ShortClip;
  captions: CaptionCue[];
  captionStyle: CaptionStyle;
  demoImages: Record<string, HTMLImageElement>;
  onClose: () => void;
  onExportComplete: (record: ExportRecord) => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  source,
  clip,
  captions,
  captionStyle,
  demoImages,
  onClose,
  onExportComplete,
}) => {
  const [resolution, setResolution] = useState<'720p' | '1080p'>('1080p');
  const [includeSrt, setIncludeSrt] = useState(true);
  const [status, setStatus] = useState<'idle' | 'rendering' | 'done' | 'error'>('idle');
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [srtDownload, setSrtDownload] = useState<{ url: string; filename: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const clipDuration = Math.max(0.5, clip.endTime - clip.startTime);

  const handleStartExport = async () => {
    setStatus('rendering');
    setProgress(0);
    setErrorMsg(null);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const exported = await exportVerticalClip({
        source,
        clip,
        captions,
        captionStyle,
        resolution,
        demoImages,
        onProgress: setProgress,
        signal: controller.signal,
      });

      const blobUrl = URL.createObjectURL(exported.blob);
      setResult(exported);
      setVideoUrl(blobUrl);
      setStatus('done');

      // Attempt immediate download (works in standalone tabs); direct anchor button below also guarantees iframe download
      triggerFileDownload(exported.blob, exported.filename);

      const srtContent = generateSrt(captions, clip.startTime, clip.endTime);
      if (srtContent.trim()) {
        const srtBlob = new Blob([srtContent], { type: 'text/plain;charset=utf-8' });
        const srtFilename = exported.filename.replace(/\.[^.]+$/, '.srt');
        const srtUrl = URL.createObjectURL(srtBlob);
        setSrtDownload({ url: srtUrl, filename: srtFilename });
        if (includeSrt) {
          triggerFileDownload(srtBlob, srtFilename);
        }
      }

      onExportComplete({
        id: `exp-${Date.now()}`,
        clipId: clip.id,
        clipTitle: clip.title,
        resolution: resolution === '1080p' ? '1080×1920' : '720×1280',
        duration: clipDuration,
        format: exported.extension,
        createdAt: new Date().toISOString(),
        filename: exported.filename,
        blobUrl,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setStatus('idle');
        setProgress(0);
        return;
      }
      setStatus('error');
      setErrorMsg(err instanceof Error ? err.message : 'Export failed in this browser.');
    }
  };

  const handleCancel = () => {
    if (status === 'rendering') {
      abortRef.current?.abort();
    } else {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#13161C] border border-white/[0.1] rounded-xl overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <h2 className="text-sm font-semibold text-[#F5F6F8]">Download YouTube Short</h2>
          <button
            type="button"
            onClick={handleCancel}
            className="p-1 rounded text-[#8B93A3] hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5">
          <div className="space-y-1">
            <div className="text-sm font-medium text-[#F5F6F8] line-clamp-1">{clip.title}</div>
            <div className="font-mono text-xs tabular-nums text-[#8B93A3]">
              9:16 Vertical · {formatTimecode(clipDuration, true)} ·{' '}
              {captionStyle.enabled ? 'Burned-in captions' : 'Captions off'}
            </div>
          </div>

          {status === 'idle' && (
            <>
              <div className="space-y-2">
                <span className="text-xs font-medium text-[#CBD2DC]">Output Resolution</span>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setResolution('720p')}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      resolution === '720p'
                        ? 'bg-[#1C2029] border-[#FF3B30] text-white'
                        : 'bg-[#0E1015] border-white/[0.08] text-[#949BA6] hover:text-white'
                    }`}
                  >
                    <div className="font-mono text-xs font-semibold tabular-nums">720 × 1280</div>
                    <div className="text-[11px] text-[#8B93A3] mt-0.5">HD 30fps · Fast</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setResolution('1080p')}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      resolution === '1080p'
                        ? 'bg-[#1C2029] border-[#FF3B30] text-white'
                        : 'bg-[#0E1015] border-white/[0.08] text-[#949BA6] hover:text-white'
                    }`}
                  >
                    <div className="font-mono text-xs font-semibold tabular-nums">1080 × 1920</div>
                    <div className="text-[11px] text-[#8B93A3] mt-0.5">Full HD 30fps · Crisp</div>
                  </button>
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 py-2 cursor-pointer">
                <div>
                  <div className="text-xs font-medium text-[#F5F6F8]">
                    Include .SRT subtitle file
                  </div>
                  <div className="text-[11px] text-[#8B93A3]">
                    Upload alongside your Short in YouTube Studio
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={includeSrt}
                  onChange={(e) => setIncludeSrt(e.target.checked)}
                  className="w-4 h-4 accent-[#FF3B30] rounded"
                />
              </label>
            </>
          )}

          {status === 'rendering' && (
            <div className="py-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-2 text-[#F5F6F8]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#FF3B30]" />
                  Rendering vertical 9:16 frames...
                </span>
                <span className="font-mono tabular-nums text-[#F5F6F8] font-semibold">
                  {progress}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full bg-[#FF3B30] transition-[width] duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="text-[11px] text-[#8B93A3]">
                Keep this tab open while Cutframe renders your vertical clip and captions.
              </p>
            </div>
          )}

          {status === 'done' && result && videoUrl && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-[#4ADE80]">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span className="text-sm font-semibold">Ready to download</span>
                <span className="font-mono text-xs tabular-nums text-[#949BA6] ml-auto">
                  {(result.blob.size / (1024 * 1024)).toFixed(2)} MB
                </span>
              </div>

              <div className="rounded-lg overflow-hidden bg-black border border-white/[0.08] flex justify-center">
                <video
                  src={videoUrl}
                  controls
                  playsInline
                  className="max-h-[220px] w-auto"
                />
              </div>

              <div className="flex flex-col gap-2">
                <a
                  href={videoUrl}
                  download={result.filename}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md text-xs font-semibold bg-[#FF3B30] hover:bg-[#E53228] text-white transition-colors"
                >
                  <Download className="w-4 h-4" />
                  Download Video ({result.extension.toUpperCase()})
                </a>

                {srtDownload && (
                  <a
                    href={srtDownload.url}
                    download={srtDownload.filename}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md text-xs font-medium bg-white/[0.07] hover:bg-white/[0.13] text-[#F5F6F8] transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Download Captions (.SRT)
                  </a>
                )}
              </div>
            </div>
          )}

          {status === 'error' && (
            <div className="p-3.5 rounded-lg bg-[#FF3B30]/10 border border-[#FF3B30]/30 text-xs text-[#FCA5A5]">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-white/[0.08] bg-[#0F1116]">
          {status === 'idle' && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-md text-xs font-medium text-[#CBD2DC] hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleStartExport}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-[#FF3B30] hover:bg-[#E53228] text-white transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Render & Download
              </button>
            </>
          )}

          {status === 'rendering' && (
            <button
              type="button"
              onClick={handleCancel}
              className="px-4 py-2 rounded-md text-xs font-medium text-[#CBD2DC] bg-white/[0.07] hover:bg-white/[0.12] transition-colors"
            >
              Cancel
            </button>
          )}

          {(status === 'done' || status === 'error') && (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md text-xs font-semibold bg-[#F5F6F8] text-[#0B0C0E] hover:bg-white transition-colors"
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
