export type FramingMode = 'fill' | 'split' | 'blur';

export interface FramingKeyframe {
  id: string;
  time: number; // absolute time in seconds on source video
  panX: number; // -1.0 (far left) to +1.0 (far right)
  panY: number; // -1.0 (top) to +1.0 (bottom)
  zoom: number; // 1.0 to 2.5
}

export interface FramingConfig {
  mode: FramingMode;
  panX: number;
  panY: number;
  zoom: number;
  splitTopPanX: number;
  splitBottomPanX: number;
  keyframes: FramingKeyframe[];
}

export interface CaptionWord {
  word: string;
  start: number;
  end: number;
}

export interface CaptionCue {
  id: string;
  start: number;
  end: number;
  text: string;
  speaker?: string;
  words?: CaptionWord[];
}

export type CaptionPresetId =
  | 'creator-bold'
  | 'clean-box'
  | 'editorial'
  | 'karaoke-pop'
  | 'podcast-split';

export interface CaptionStyle {
  enabled: boolean;
  preset: CaptionPresetId;
  accentColor: string;
  textColor: string;
  fontSize: number; // relative scale 0.7 to 1.45
  positionY: number; // 0.15 to 0.85 vertical fraction
  uppercase: boolean;
  outline: boolean;
  maxWordsPerLine: number; // 2 to 5
}

export interface ShortClip {
  id: string;
  title: string;
  hook: string;
  reason: string;
  hashtags: string[];
  startTime: number;
  endTime: number;
  framing: FramingConfig;
  favorite: boolean;
  exportedCount: number;
}

export interface DemoScene {
  startTime: number;
  endTime: number;
  imageSrc: string;
  label: string;
  panDrift: number;
}

export interface VideoSource {
  kind: 'file' | 'demo';
  title: string;
  url?: string;
  file?: File;
  duration: number;
  width: number;
  height: number;
  waveform: number[];
  demoScenes?: DemoScene[];
  summary?: string;
}

export interface ExportRecord {
  id: string;
  clipId: string;
  clipTitle: string;
  resolution: string;
  duration: number;
  format: string;
  createdAt: string;
  filename?: string;
  blobUrl?: string;
}

export interface KeyframeSample {
  time: number;
  dataBase64: string;
  mimeType: string;
}
