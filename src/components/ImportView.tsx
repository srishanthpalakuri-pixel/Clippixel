import React, { useRef, useState } from 'react';
import { ArrowRight, Film, Upload } from 'lucide-react';
import { DEMO_IMAGES } from '../lib/demoProject';

export interface ImportSettings {
  autoAnalyze: boolean;
  targetClipCount: number;
  preferredLength: 'short' | 'medium' | 'long';
}

interface ImportViewProps {
  settings: ImportSettings;
  hasActiveProject: boolean;
  isBusy: boolean;
  onUpdateSettings: (next: ImportSettings) => void;
  onSelectFile: (file: File) => void;
  onLoadDemo: () => void;
  onBackToStudio: () => void;
}

export const ImportView: React.FC<ImportViewProps> = ({
  settings,
  hasActiveProject,
  isBusy,
  onUpdateSettings,
  onSelectFile,
  onLoadDemo,
  onBackToStudio,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (file.type.startsWith('video/') || /\.(mp4|mov|webm|mkv|m4v)$/i.test(file.name)) {
      onSelectFile(file);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto studio-scroll bg-[#0B0C0E]">
      <div className="max-w-[1160px] mx-auto px-8 py-12 space-y-10">
        {/* Heading */}
        <div className="flex items-end justify-between gap-6 border-b border-white/[0.08] pb-6">
          <div className="space-y-2 max-w-2xl">
            <h1 className="text-3xl font-bold tracking-tight text-[#F5F6F8]">
              Turn long-format videos into YouTube Shorts
            </h1>
            <p className="text-sm text-[#949BA6] leading-relaxed">
              Drop a full YouTube episode, podcast, or tutorial below. Cutframe extracts standout moments, generates word-synced captions, and reframes 16:9 footage into 9:16 vertical video.
            </p>
          </div>
          {hasActiveProject && (
            <button
              type="button"
              onClick={onBackToStudio}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#CBD2DC] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Return to Studio
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Balanced 2-Column Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Upload Dropzone & AI Options */}
          <div className="lg:col-span-7 flex flex-col justify-between gap-6 bg-[#121419] border border-white/[0.08] rounded-xl p-6">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                handleFiles(e.dataTransfer.files);
              }}
              onClick={() => !isBusy && inputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !isBusy) {
                  e.preventDefault();
                  inputRef.current?.click();
                }
              }}
              className={`flex-1 min-h-[240px] flex flex-col items-center justify-center text-center p-8 rounded-lg border-2 border-dashed transition-colors cursor-pointer ${
                isDragging
                  ? 'border-[#FF3B30] bg-[#FF3B30]/[0.06]'
                  : 'border-white/[0.14] hover:border-white/[0.28] bg-[#0D0F13]'
              }`}
            >
              <input
                ref={inputRef}
                type="file"
                accept="video/mp4,video/webm,video/quicktime,video/*"
                className="hidden"
                onChange={(e) => handleFiles(e.target.files)}
              />
              <div className="w-12 h-12 rounded-lg bg-white/[0.06] flex items-center justify-center mb-4">
                <Upload className="w-5 h-5 text-[#F5F6F8]" />
              </div>
              <p className="text-base font-semibold text-[#F5F6F8]">
                Drop your long-format video here
              </p>
              <p className="text-xs text-[#8B93A3] mt-1.5 max-w-sm">
                Supports MP4, MOV, and WebM. Local playback runs at full speed directly in your browser.
              </p>
              <span className="mt-5 inline-flex items-center px-4 py-2 rounded-md text-xs font-semibold bg-[#FF3B30] text-white hover:bg-[#E53228] transition-colors">
                Choose Video File
              </span>
            </div>

            {/* Analysis Preferences */}
            <div className="pt-4 border-t border-white/[0.08] space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-[#F5F6F8]">
                    Auto-discover clips & captions on import
                  </div>
                  <div className="text-[11px] text-[#8B93A3] mt-0.5">
                    Extracts audio and keyframes to suggest vertical Shorts cuts automatically
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.autoAnalyze}
                  onClick={() =>
                    onUpdateSettings({ ...settings, autoAnalyze: !settings.autoAnalyze })
                  }
                  className={`w-10 h-5 rounded-full transition-colors p-0.5 shrink-0 ${
                    settings.autoAnalyze ? 'bg-[#FF3B30]' : 'bg-white/[0.14]'
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white transition-transform ${
                      settings.autoAnalyze ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <span className="text-[11px] font-medium text-[#949BA6]">Preferred Clip Length</span>
                  <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#0B0C0E] rounded-md border border-white/[0.06]">
                    {(
                      [
                        { id: 'short', label: '15–30s' },
                        { id: 'medium', label: '25–50s' },
                        { id: 'long', label: '40–58s' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onUpdateSettings({ ...settings, preferredLength: opt.id })
                        }
                        className={`py-1.5 text-[11px] font-mono tabular-nums rounded transition-colors ${
                          settings.preferredLength === opt.id
                            ? 'bg-[#1D2129] text-white'
                            : 'text-[#8B93A3] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[11px] font-medium text-[#949BA6]">Clips to Suggest</span>
                  <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#0B0C0E] rounded-md border border-white/[0.06]">
                    {[3, 4, 6].map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() =>
                          onUpdateSettings({ ...settings, targetClipCount: count })
                        }
                        className={`py-1.5 text-[11px] font-mono tabular-nums rounded transition-colors ${
                          settings.targetClipCount === count
                            ? 'bg-[#1D2129] text-white'
                            : 'text-[#8B93A3] hover:text-white'
                        }`}
                      >
                        {count} clips
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Demo Footage Card */}
          <div className="lg:col-span-5 flex flex-col justify-between bg-[#121419] border border-white/[0.08] rounded-xl overflow-hidden">
            <div className="relative aspect-video w-full bg-[#181C24] overflow-hidden">
              {!imgFailed ? (
                <img
                  src={DEMO_IMAGES.host}
                  alt="Sample creator studio video footage for testing vertical framing"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#191D26] to-[#0E1015] text-[#8B93A3]">
                  <Film className="w-7 h-7" />
                  <span className="text-xs">Creator Studio Demo</span>
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#121419] via-[#121419]/60 to-transparent" />
            </div>

            <div className="p-6 flex-1 flex flex-col justify-between space-y-5">
              <div className="space-y-2">
                <div className="text-xs font-mono tabular-nums text-[#8B93A3]">
                  01:36 · 1920×1080 · 3 pre-built cuts
                </div>
                <h2 className="text-lg font-semibold text-[#F5F6F8]">
                  Try with Sample Creator Footage
                </h2>
                <p className="text-xs text-[#949BA6] leading-relaxed">
                  Test single-speaker 9:16 crop panning, Split 2-Up podcast framing, blurred workbench framing, word-synced captions, and direct vertical export without uploading a file first.
                </p>
              </div>

              <button
                type="button"
                onClick={onLoadDemo}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-md text-xs font-semibold bg-white/[0.08] hover:bg-white/[0.14] text-[#F5F6F8] border border-white/[0.1] transition-colors"
              >
                Load Sample Studio
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
