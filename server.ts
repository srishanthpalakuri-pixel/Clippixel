import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable AI clip discovery and auto-captions.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'API key was rejected. Check your GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Rate limit or quota reached. Wait a moment or upgrade your key in Settings > Secrets.',
    };
  }
  if (raw.includes('GEMINI_API_KEY is not configured')) {
    return { status: 500, message: raw };
  }
  return { status: 500, message: raw || 'AI analysis failed.' };
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : '';
      const retryable = msg.includes('503') || msg.includes('500') || msg.includes('UNAVAILABLE');
      if (!retryable || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 750 * attempt));
    }
  }
  throw lastError;
}

const app = express();
app.use(express.json({ limit: '45mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// 1. Analyze full long-format video (audio + sampled keyframes) -> viral clips + captions
app.post('/api/analyze-video', async (req, res) => {
  try {
    const {
      audioBase64,
      audioMimeType = 'audio/wav',
      duration,
      videoTitle = 'Untitled Video',
      keyframes = [],
      targetClipCount = 4,
      preferredLength = 'medium',
    } = req.body as {
      audioBase64?: string;
      audioMimeType?: string;
      duration?: number;
      videoTitle?: string;
      keyframes?: Array<{ time: number; dataBase64: string; mimeType?: string }>;
      targetClipCount?: number;
      preferredLength?: 'short' | 'medium' | 'long';
    };

    if (!audioBase64 && (!Array.isArray(keyframes) || keyframes.length === 0)) {
      res.status(400).json({ error: 'Provide extracted video audio or keyframes for analysis.' });
      return;
    }

    const safeDuration = typeof duration === 'number' && duration > 0 ? duration : 60;
    const clampedClipCount = Math.max(1, Math.min(8, Number(targetClipCount) || 4));
    const lengthRange =
      preferredLength === 'short'
        ? '15 to 30 seconds'
        : preferredLength === 'long'
          ? '40 to 58 seconds'
          : '25 to 50 seconds';

    const ai = getAiClient();

    const parts: Array<
      | { inlineData: { mimeType: string; data: string } }
      | { text: string }
    > = [];

    if (audioBase64) {
      parts.push({
        inlineData: {
          mimeType: audioMimeType,
          data: audioBase64,
        },
      });
    }

    const sampledFrames = Array.isArray(keyframes) ? keyframes.slice(0, 6) : [];
    for (const frame of sampledFrames) {
      if (frame?.dataBase64) {
        parts.push({
          text: `Keyframe at ${Number(frame.time || 0).toFixed(1)}s:`,
        });
        parts.push({
          inlineData: {
            mimeType: frame.mimeType || 'image/jpeg',
            data: frame.dataBase64,
          },
        });
      }
    }

    parts.push({
      text: `You are an expert YouTube Shorts video editor.
Analyze the attached audio and keyframes from the long-format YouTube video "${videoTitle}" (total duration: ${safeDuration.toFixed(1)} seconds).

Tasks:
1. Identify up to ${clampedClipCount} high-retention vertical YouTube Shorts clips (each ideally ${lengthRange}, strictly within 0 to ${safeDuration.toFixed(1)} seconds; if the source video is shorter than 35 seconds, create 1 to 2 tight clips covering the strongest parts).
2. For each clip, determine the best vertical 9:16 framing mode based on the keyframes:
   - "fill": standard 9:16 crop focused on a single speaker or primary subject. Estimate suggestedPanX from -0.75 (subject on far left) to 0.75 (subject on far right), 0.0 for center.
   - "split": two-up stacked vertical split when two speakers sit on opposite left and right sides of the 16:9 frame.
   - "blur": letterboxed 16:9 over a blurred backdrop when full horizontal screen/slides/wide scene detail matters.
3. Produce accurate, punchy timestamped automatic captions covering the spoken dialogue in the selected clips (or the whole video if concise). Keep each caption segment short (3 to 6 words, 1.2 to 2.8 seconds each) for fast YouTube Shorts readability, with accurate start and end timestamps in seconds relative to the full source video.

Return valid JSON matching the requested schema.`,
    });

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description: 'Concise one-sentence summary of the source video.',
              },
              clips: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING, description: 'Catchy YouTube Shorts title.' },
                    hook: { type: Type.STRING, description: 'Opening hook sentence of the clip.' },
                    startTime: { type: Type.NUMBER, description: 'Clip start time in seconds.' },
                    endTime: { type: Type.NUMBER, description: 'Clip end time in seconds.' },
                    framingMode: {
                      type: Type.STRING,
                      description: 'One of: fill, split, blur.',
                    },
                    suggestedPanX: {
                      type: Type.NUMBER,
                      description: 'Horizontal crop offset from -0.75 (left) to 0.75 (right).',
                    },
                    reason: {
                      type: Type.STRING,
                      description: 'Why this segment works as a standalone Short.',
                    },
                    hashtags: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                  },
                  required: [
                    'title',
                    'hook',
                    'startTime',
                    'endTime',
                    'framingMode',
                    'suggestedPanX',
                    'reason',
                    'hashtags',
                  ],
                },
              },
              captions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    start: { type: Type.NUMBER, description: 'Cue start time in seconds.' },
                    end: { type: Type.NUMBER, description: 'Cue end time in seconds.' },
                    text: { type: Type.STRING, description: 'Short 3-6 word caption line.' },
                    speaker: { type: Type.STRING, description: 'Optional speaker label.' },
                  },
                  required: ['start', 'end', 'text'],
                },
              },
            },
            required: ['summary', 'clips', 'captions'],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 2. Transcribe a specific trimmed clip with tight word/phrase timing
app.post('/api/transcribe-clip', async (req, res) => {
  try {
    const {
      audioBase64,
      audioMimeType = 'audio/wav',
      clipStart = 0,
      clipDuration = 30,
    } = req.body as {
      audioBase64?: string;
      audioMimeType?: string;
      clipStart?: number;
      clipDuration?: number;
    };

    if (!audioBase64) {
      res.status(400).json({ error: 'Audio clip data is required for transcription.' });
      return;
    }

    const ai = getAiClient();

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: audioMimeType,
                data: audioBase64,
              },
            },
            {
              text: `Transcribe the spoken audio accurately for YouTube Shorts captions.
The audio segment lasts ${Number(clipDuration).toFixed(2)} seconds (local timestamps from 0.0 to ${Number(clipDuration).toFixed(2)}).
Break the transcript into punchy 2-to-5 word caption segments with precise local start and end times, AND include per-word start/end timestamps inside each segment so individual words can be highlighted karaoke-style in sync with speech.
If there is no speech, return an empty captions array.`,
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              captions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    start: { type: Type.NUMBER, description: 'Local start time in seconds.' },
                    end: { type: Type.NUMBER, description: 'Local end time in seconds.' },
                    text: { type: Type.STRING, description: 'Caption segment text.' },
                    words: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          word: { type: Type.STRING },
                          start: { type: Type.NUMBER },
                          end: { type: Type.NUMBER },
                        },
                        required: ['word', 'start', 'end'],
                      },
                    },
                  },
                  required: ['start', 'end', 'text', 'words'],
                },
              },
            },
            required: ['captions'],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{"captions":[]}').trim()) as {
      captions?: Array<{
        start: number;
        end: number;
        text: string;
        words?: Array<{ word: string; start: number; end: number }>;
      }>;
    };

    const offset = Number(clipStart) || 0;
    const shifted = (parsed.captions ?? []).map((cue) => ({
      start: Number((cue.start + offset).toFixed(2)),
      end: Number((cue.end + offset).toFixed(2)),
      text: cue.text,
      words: (cue.words ?? []).map((w) => ({
        word: w.word,
        start: Number((w.start + offset).toFixed(2)),
        end: Number((w.end + offset).toFixed(2)),
      })),
    }));

    res.json({ captions: shifted });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 3. Auto-frame vertical crop keyframes using Gemini Vision on sampled frames
app.post('/api/auto-frame', async (req, res) => {
  try {
    const { keyframes = [] } = req.body as {
      keyframes?: Array<{ time: number; dataBase64: string; mimeType?: string }>;
    };

    if (!Array.isArray(keyframes) || keyframes.length === 0) {
      res.status(400).json({ error: 'Sampled frames are required for AI auto-framing.' });
      return;
    }

    const ai = getAiClient();
    const frames = keyframes.slice(0, 6);
    const parts: Array<
      | { inlineData: { mimeType: string; data: string } }
      | { text: string }
    > = [];

    for (const f of frames) {
      parts.push({ text: `Frame at ${Number(f.time).toFixed(2)}s:` });
      parts.push({
        inlineData: {
          mimeType: f.mimeType || 'image/jpeg',
          data: f.dataBase64,
        },
      });
    }

    parts.push({
      text: `You are a cinematographer reframing a 16:9 horizontal video into a 9:16 vertical YouTube Short.
Inspect each timestamped 16:9 frame above:
1. Choose the best overall framingMode:
   - "split" if two people sit clearly on opposite left and right halves of the frame (podcast/interview)
   - "blur" if it's a wide screen recording, slides, or wide landscape where cropping loses essential content
   - "fill" for standard single-subject vertical crop tracking.
2. For each frame timestamp, determine the horizontal pan target panX from -0.85 (far left of 16:9 frame) to +0.85 (far right of 16:9 frame), 0.0 for dead center, to keep the main speaker's face or primary action centered in the 9:16 crop window.
3. Also provide recommended splitTopPanX and splitBottomPanX if framingMode is "split" (e.g., -0.55 for left speaker, +0.55 for right speaker).`,
    });

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              framingMode: { type: Type.STRING, description: 'fill, split, or blur' },
              splitTopPanX: { type: Type.NUMBER },
              splitBottomPanX: { type: Type.NUMBER },
              note: { type: Type.STRING, description: 'Short explanation of detected framing.' },
              points: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    time: { type: Type.NUMBER },
                    panX: { type: Type.NUMBER },
                    panY: { type: Type.NUMBER },
                    zoom: { type: Type.NUMBER },
                  },
                  required: ['time', 'panX', 'panY', 'zoom'],
                },
              },
            },
            required: ['framingMode', 'note', 'points'],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cutframe studio running on http://localhost:${PORT}`);
  });
}

startServer();
