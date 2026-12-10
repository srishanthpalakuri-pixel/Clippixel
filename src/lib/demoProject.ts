import type { CaptionCue, CaptionStyle, ShortClip, VideoSource } from '../types';

export const DEMO_IMAGES = {
  host: '/src/assets/images/demo_youtube_host_1796931041777.jpg',
  podcast: '/src/assets/images/demo_podcast_duo_1796931041656.jpg',
  workbench: '/src/assets/images/demo_gear_workbench_1796931042062.jpg',
};

function buildWordTiming(text: string, start: number, end: number) {
  const words = text.trim().split(/\s+/);
  const totalChars = Math.max(1, words.reduce((acc, w) => acc + w.length, 0));
  const duration = Math.max(0.2, end - start);
  let cursor = start;
  return words.map((word) => {
    const share = (word.length / totalChars) * duration;
    const wStart = Number(cursor.toFixed(2));
    const wEnd = Number((cursor + share).toFixed(2));
    cursor += share;
    return { word, start: wStart, end: wEnd };
  });
}

function makeCue(
  id: string,
  start: number,
  end: number,
  text: string,
  speaker?: string
): CaptionCue {
  return {
    id,
    start,
    end,
    text,
    speaker,
    words: buildWordTiming(text, start, end),
  };
}

function createDemoWaveform(bars = 140): number[] {
  const result: number[] = [];
  for (let i = 0; i < bars; i++) {
    const t = i / bars;
    // Simulate natural speech bursts with brief pauses between scenes
    const scenePause =
      Math.abs(t - 0.36) < 0.02 || Math.abs(t - 0.72) < 0.02 ? 0.14 : 1;
    const cadence =
      0.45 +
      0.32 * Math.sin(i * 0.72) +
      0.18 * Math.cos(i * 1.9) +
      0.12 * Math.sin(i * 3.4);
    result.push(Math.max(0.1, Math.min(0.98, cadence * scenePause)));
  }
  return result;
}

export const DEFAULT_CAPTION_STYLE: CaptionStyle = {
  enabled: true,
  preset: 'creator-bold',
  accentColor: '#FACC15',
  textColor: '#FFFFFF',
  fontSize: 1.0,
  positionY: 0.72,
  uppercase: true,
  outline: true,
  maxWordsPerLine: 3,
};

export function createDemoProject(): {
  source: VideoSource;
  clips: ShortClip[];
  captions: CaptionCue[];
} {
  const source: VideoSource = {
    kind: 'demo',
    title: 'Creator Studio Breakdown — Lighting, Audio & Retention (Full Episode)',
    duration: 96,
    width: 1920,
    height: 1080,
    waveform: createDemoWaveform(140),
    summary:
      'A three-part YouTube creator breakdown covering 3-second retention hooks, dual-host podcast framing, and 50mm lens depth.',
    demoScenes: [
      {
        startTime: 0,
        endTime: 35,
        imageSrc: DEMO_IMAGES.host,
        label: 'Solo Studio Desk',
        panDrift: 0.04,
      },
      {
        startTime: 35,
        endTime: 69,
        imageSrc: DEMO_IMAGES.podcast,
        label: 'Dual-Host Podcast Set',
        panDrift: 0.025,
      },
      {
        startTime: 69,
        endTime: 96,
        imageSrc: DEMO_IMAGES.workbench,
        label: 'Camera Rig Workbench',
        panDrift: 0.03,
      },
    ],
  };

  const clips: ShortClip[] = [
    {
      id: 'demo-clip-1',
      title: 'The 3-second hook that doubles Shorts retention',
      hook: 'Most creators lose sixty percent of viewers before second four.',
      reason: 'Strong curiosity gap right at the opening frame with clear visual pacing.',
      hashtags: ['#YouTubeShorts', '#CreatorTips', '#VideoEditing', '#Retention'],
      startTime: 2,
      endTime: 31,
      favorite: true,
      exportedCount: 0,
      framing: {
        mode: 'fill',
        panX: -0.34,
        panY: -0.04,
        zoom: 1.08,
        splitTopPanX: -0.45,
        splitBottomPanX: 0.45,
        keyframes: [
          { id: 'kf-1a', time: 2, panX: -0.36, panY: -0.04, zoom: 1.05 },
          { id: 'kf-1b', time: 18, panX: -0.32, panY: -0.06, zoom: 1.16 },
          { id: 'kf-1c', time: 30, panX: -0.34, panY: -0.04, zoom: 1.08 },
        ],
      },
    },
    {
      id: 'demo-clip-2',
      title: 'Why two-camera podcasts outperform solo rants',
      hook: 'When two people disagree on camera, watch time climbs immediately.',
      reason: 'Dynamic back-and-forth exchange suited for stacked Split 2-Up framing.',
      hashtags: ['#PodcastClips', '#YouTubeGrowth', '#ShortsStrategy'],
      startTime: 36,
      endTime: 66,
      favorite: false,
      exportedCount: 0,
      framing: {
        mode: 'split',
        panX: 0,
        panY: -0.08,
        zoom: 1.18,
        splitTopPanX: -0.58,
        splitBottomPanX: 0.58,
        keyframes: [],
      },
    },
    {
      id: 'demo-clip-3',
      title: 'One 50mm lens adjustment for instant cinema depth',
      hook: 'Stop pushing your key light straight at the lens.',
      reason: 'Tactile hardware demonstration that keeps wide workbench framing intact.',
      hashtags: ['#Filmmaking', '#CameraGear', '#LightingSetup'],
      startTime: 70,
      endTime: 94,
      favorite: false,
      exportedCount: 0,
      framing: {
        mode: 'blur',
        panX: 0,
        panY: 0,
        zoom: 1.0,
        splitTopPanX: -0.4,
        splitBottomPanX: 0.4,
        keyframes: [],
      },
    },
  ];

  const captions: CaptionCue[] = [
    // Clip 1 cues (2s - 31s)
    makeCue('c1', 2.2, 5.0, 'Most creators lose sixty percent', 'Host'),
    makeCue('c2', 5.0, 7.6, 'of viewers before second four', 'Host'),
    makeCue('c3', 7.8, 10.8, 'because they open with a greeting', 'Host'),
    makeCue('c4', 10.9, 13.8, 'instead of the actual payoff.', 'Host'),
    makeCue('c5', 14.2, 17.4, 'Cut straight to the tension point', 'Host'),
    makeCue('c6', 17.5, 20.8, 'frame your subject dead center', 'Host'),
    makeCue('c7', 20.9, 24.4, 'and burn punchy captions right here', 'Host'),
    makeCue('c8', 24.5, 27.8, 'above the YouTube title bar', 'Host'),
    makeCue('c9', 27.9, 30.8, 'so muted viewers stay locked in.', 'Host'),

    // Clip 2 cues (36s - 66s)
    makeCue('c10', 36.4, 39.6, 'When two people debate live', 'Alex'),
    makeCue('c11', 39.7, 43.0, 'the audience tracks every reaction', 'Alex'),
    makeCue('c12', 43.2, 46.5, 'even before the other host speaks.', 'Maya'),
    makeCue('c13', 46.7, 50.0, 'If you crop to one face', 'Maya'),
    makeCue('c14', 50.1, 53.6, 'you lose half the comedic timing.', 'Maya'),
    makeCue('c15', 53.9, 57.5, 'Stacking both hosts in split frame', 'Alex'),
    makeCue('c16', 57.6, 61.4, 'keeps both expressions visible at once', 'Alex'),
    makeCue('c17', 61.5, 65.5, 'and doubles swipe-through completion.', 'Maya'),

    // Clip 3 cues (70s - 94s)
    makeCue('c18', 70.3, 73.6, 'Stop pushing your main key light', 'Host'),
    makeCue('c19', 73.7, 77.2, 'flat against your workbench subject.', 'Host'),
    makeCue('c20', 77.5, 81.2, 'Pull that softbox forty-five degrees', 'Host'),
    makeCue('c21', 81.3, 85.0, 'open the fifty millimeter wide', 'Host'),
    makeCue('c22', 85.2, 89.4, 'and keep the full rig visible', 'Host'),
    makeCue('c23', 89.5, 93.6, 'with a clean blurred vertical backdrop.', 'Host'),
  ];

  return { source, clips, captions };
}
