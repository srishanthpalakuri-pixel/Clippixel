import type { CaptionCue, CaptionStyle, FramingConfig } from '../types';

export interface EvaluatedFraming {
  panX: number;
  panY: number;
  zoom: number;
}

function smoothstep(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped * clamped * (3 - 2 * clamped);
}

export function evaluateFramingAtTime(
  framing: FramingConfig,
  currentTime: number
): EvaluatedFraming {
  const kfs = framing.keyframes;
  if (!kfs || kfs.length === 0) {
    return { panX: framing.panX, panY: framing.panY, zoom: framing.zoom };
  }

  const sorted = [...kfs].sort((a, b) => a.time - b.time);
  if (currentTime <= sorted[0].time) {
    return { panX: sorted[0].panX, panY: sorted[0].panY, zoom: sorted[0].zoom };
  }
  if (currentTime >= sorted[sorted.length - 1].time) {
    const last = sorted[sorted.length - 1];
    return { panX: last.panX, panY: last.panY, zoom: last.zoom };
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (currentTime >= a.time && currentTime <= b.time) {
      const span = Math.max(0.001, b.time - a.time);
      const t = smoothstep((currentTime - a.time) / span);
      return {
        panX: a.panX + (b.panX - a.panX) * t,
        panY: a.panY + (b.panY - a.panY) * t,
        zoom: a.zoom + (b.zoom - a.zoom) * t,
      };
    }
  }

  return { panX: framing.panX, panY: framing.panY, zoom: framing.zoom };
}

export function computeCropRect(
  srcW: number,
  srcH: number,
  targetAspect: number,
  panX: number,
  panY: number,
  zoom: number
): { sx: number; sy: number; sw: number; sh: number } {
  const safeZoom = Math.max(1, Math.min(3, zoom));
  const srcAspect = srcW / Math.max(1, srcH);

  let baseW: number;
  let baseH: number;
  if (srcAspect > targetAspect) {
    baseH = srcH;
    baseW = srcH * targetAspect;
  } else {
    baseW = srcW;
    baseH = srcW / targetAspect;
  }

  const sw = baseW / safeZoom;
  const sh = baseH / safeZoom;

  const maxOffsetX = Math.max(0, (srcW - sw) / 2);
  const maxOffsetY = Math.max(0, (srcH - sh) / 2);

  const cx = srcW / 2 + Math.max(-1, Math.min(1, panX)) * maxOffsetX;
  const cy = srcH / 2 + Math.max(-1, Math.min(1, panY)) * maxOffsetY;

  const sx = Math.max(0, Math.min(srcW - sw, cx - sw / 2));
  const sy = Math.max(0, Math.min(srcH - sh, cy - sh / 2));

  return { sx, sy, sw, sh };
}

export function drawMediaWithFraming(
  ctx: CanvasRenderingContext2D,
  media: CanvasImageSource,
  srcW: number,
  srcH: number,
  outW: number,
  outH: number,
  framing: FramingConfig,
  currentTime: number,
  subtleMotionOffset = 0
): void {
  ctx.fillStyle = '#07080A';
  ctx.fillRect(0, 0, outW, outH);

  if (srcW <= 0 || srcH <= 0) return;

  const evaluated = evaluateFramingAtTime(framing, currentTime);
  const panX = Math.max(-1, Math.min(1, evaluated.panX + subtleMotionOffset));
  const panY = evaluated.panY;
  const zoom = evaluated.zoom;

  if (framing.mode === 'fill') {
    const crop = computeCropRect(srcW, srcH, outW / outH, panX, panY, zoom);
    ctx.drawImage(media, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, outW, outH);
    return;
  }

  if (framing.mode === 'split') {
    const halfH = Math.floor(outH / 2);
    const halfAspect = outW / halfH;
    const topCrop = computeCropRect(
      srcW,
      srcH,
      halfAspect,
      Math.max(-1, Math.min(1, framing.splitTopPanX + subtleMotionOffset * 0.5)),
      panY,
      Math.max(1.12, zoom)
    );
    const bottomCrop = computeCropRect(
      srcW,
      srcH,
      halfAspect,
      Math.max(-1, Math.min(1, framing.splitBottomPanX - subtleMotionOffset * 0.5)),
      panY,
      Math.max(1.12, zoom)
    );

    ctx.drawImage(media, topCrop.sx, topCrop.sy, topCrop.sw, topCrop.sh, 0, 0, outW, halfH);
    ctx.drawImage(
      media,
      bottomCrop.sx,
      bottomCrop.sy,
      bottomCrop.sw,
      bottomCrop.sh,
      0,
      halfH,
      outW,
      outH - halfH
    );

    // Crisp hairline divider between dual speakers
    ctx.fillStyle = '#0B0C0E';
    ctx.fillRect(0, halfH - Math.round(outH * 0.002), outW, Math.max(3, Math.round(outH * 0.004)));
    return;
  }

  // 'blur' mode: full 16:9 letterboxed over soft blurred backdrop
  ctx.save();
  const bgCrop = computeCropRect(srcW, srcH, outW / outH, panX, 0, 1.15);
  ctx.filter = `blur(${Math.round(outW * 0.032)}px) brightness(0.42) saturate(1.15)`;
  ctx.drawImage(
    media,
    bgCrop.sx,
    bgCrop.sy,
    bgCrop.sw,
    bgCrop.sh,
    -outW * 0.06,
    -outH * 0.06,
    outW * 1.12,
    outH * 1.12
  );
  ctx.restore();

  const fitScale = Math.min(outW / srcW, (outH * 0.68) / srcH) * Math.min(1.35, zoom);
  const drawW = srcW * fitScale;
  const drawH = srcH * fitScale;
  const drawX = (outW - drawW) / 2 - panX * Math.max(0, (drawW - outW) / 2);
  const drawY = (outH - drawH) / 2 + panY * (outH * 0.14);

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = Math.round(outW * 0.04);
  ctx.shadowOffsetY = Math.round(outH * 0.01);
  ctx.drawImage(media, 0, 0, srcW, srcH, drawX, drawY, drawW, drawH);
  ctx.restore();
}

function getActiveWordIndex(cue: CaptionCue, currentTime: number, wordCount: number): number {
  if (wordCount <= 0) return -1;

  if (cue.words && cue.words.length === wordCount) {
    for (let i = 0; i < cue.words.length; i++) {
      if (currentTime >= cue.words[i].start && currentTime <= cue.words[i].end) {
        return i;
      }
    }
    // Find last word already started
    let latest = 0;
    for (let i = 0; i < cue.words.length; i++) {
      if (currentTime >= cue.words[i].start) latest = i;
    }
    return latest;
  }

  const duration = Math.max(0.1, cue.end - cue.start);
  const progress = Math.max(0, Math.min(0.999, (currentTime - cue.start) / duration));
  return Math.floor(progress * wordCount);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function drawAnimatedCaption(
  ctx: CanvasRenderingContext2D,
  cue: CaptionCue | undefined,
  currentTime: number,
  outW: number,
  outH: number,
  style: CaptionStyle
): void {
  if (!style.enabled || !cue || !cue.text.trim()) return;

  const rawWords = cue.text.trim().split(/\s+/);
  if (rawWords.length === 0) return;

  const displayWords = rawWords.map((w) => (style.uppercase ? w.toUpperCase() : w));
  const activeIdx = getActiveWordIndex(cue, currentTime, displayWords.length);

  const baseFontPx = Math.round(outW * 0.068 * style.fontSize);
  const fontFamily =
    style.preset === 'editorial'
      ? '"DM Sans", sans-serif'
      : '"Plus Jakarta Sans", sans-serif';
  const fontWeight = style.preset === 'editorial' ? '600' : '800';

  ctx.save();
  ctx.font = `${fontWeight} ${baseFontPx}px ${fontFamily}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  // Split words into lines based on maxWordsPerLine and max width
  const maxLineWidth = outW * 0.84;
  const spaceWidth = ctx.measureText(' ').width * 1.15;

  interface WordToken {
    text: string;
    index: number;
    width: number;
  }

  const lines: WordToken[][] = [];
  let currentLine: WordToken[] = [];
  let currentWidth = 0;

  displayWords.forEach((word, index) => {
    const w = ctx.measureText(word).width;
    const wouldExceedCount = currentLine.length >= style.maxWordsPerLine;
    const wouldExceedWidth = currentLine.length > 0 && currentWidth + spaceWidth + w > maxLineWidth;

    if (wouldExceedCount || wouldExceedWidth) {
      lines.push(currentLine);
      currentLine = [{ text: word, index, width: w }];
      currentWidth = w;
    } else {
      currentLine.push({ text: word, index, width: w });
      currentWidth = currentLine.length === 1 ? w : currentWidth + spaceWidth + w;
    }
  });
  if (currentLine.length > 0) lines.push(currentLine);

  const lineHeight = baseFontPx * 1.28;
  const totalHeight = lines.length * lineHeight;
  const anchorY =
    style.preset === 'podcast-split'
      ? outH * 0.5
      : outH * Math.max(0.14, Math.min(0.86, style.positionY));
  const startY = anchorY - totalHeight / 2 + lineHeight / 2;

  // Clean Box / Podcast Split backdrop box
  if (style.preset === 'clean-box') {
    const widest = Math.max(
      ...lines.map(
        (line) =>
          line.reduce((acc, item) => acc + item.width, 0) +
          Math.max(0, line.length - 1) * spaceWidth
      )
    );
    const padX = baseFontPx * 0.55;
    const padY = baseFontPx * 0.35;
    const boxW = widest + padX * 2;
    const boxH = totalHeight + padY * 2;
    ctx.fillStyle = 'rgba(11, 12, 14, 0.82)';
    drawRoundedRect(ctx, (outW - boxW) / 2, anchorY - boxH / 2, boxW, boxH, baseFontPx * 0.32);
    ctx.fill();
  }

  // Subtle dark legibility gradient scrim behind text when no box is used
  if (style.preset === 'editorial') {
    const scrimH = totalHeight + baseFontPx * 1.4;
    const grad = ctx.createLinearGradient(0, anchorY - scrimH / 2, 0, anchorY + scrimH / 2);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, 'rgba(0,0,0,0.48)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, anchorY - scrimH / 2, outW, scrimH);
  }

  lines.forEach((line, lineIdx) => {
    const lineWidth =
      line.reduce((acc, item) => acc + item.width, 0) +
      Math.max(0, line.length - 1) * spaceWidth;
    let cursorX = (outW - lineWidth) / 2;
    const lineY = startY + lineIdx * lineHeight;

    line.forEach((token) => {
      const isActive = token.index === activeIdx;
      const isSpoken = token.index <= activeIdx;

      ctx.save();

      if (style.preset === 'karaoke-pop' && isActive) {
        const padX = baseFontPx * 0.24;
        const padY = baseFontPx * 0.16;
        ctx.fillStyle = style.accentColor;
        drawRoundedRect(
          ctx,
          cursorX - padX,
          lineY - baseFontPx * 0.58 - padY * 0.3,
          token.width + padX * 2,
          baseFontPx * 1.16 + padY * 0.6,
          baseFontPx * 0.22
        );
        ctx.fill();
      }

      if (style.preset === 'podcast-split') {
        const padX = baseFontPx * 0.22;
        const padY = baseFontPx * 0.12;
        ctx.fillStyle = isActive ? style.accentColor : 'rgba(11, 12, 14, 0.88)';
        drawRoundedRect(
          ctx,
          cursorX - padX,
          lineY - baseFontPx * 0.56 - padY * 0.2,
          token.width + padX * 2,
          baseFontPx * 1.12 + padY * 0.4,
          baseFontPx * 0.18
        );
        ctx.fill();
      }

      // Scale pop slightly on active word for creator-bold and karaoke-pop
      const scale =
        isActive && (style.preset === 'creator-bold' || style.preset === 'karaoke-pop')
          ? 1.07
          : 1;
      const wordCenterX = cursorX + token.width / 2;
      ctx.translate(wordCenterX, lineY);
      ctx.scale(scale, scale);

      if (style.outline && style.preset !== 'editorial' && style.preset !== 'podcast-split') {
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(4, baseFontPx * 0.16);
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.92)';
        ctx.strokeText(token.text, -token.width / 2, 0);
      }

      ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
      ctx.shadowBlur = style.preset === 'editorial' ? 12 : 8;
      ctx.shadowOffsetY = 3;

      if (style.preset === 'karaoke-pop' && isActive) {
        ctx.fillStyle = '#0B0C0E';
      } else if (style.preset === 'podcast-split' && isActive) {
        ctx.fillStyle = '#0B0C0E';
      } else if (isActive) {
        ctx.fillStyle = style.accentColor;
      } else if (style.preset === 'clean-box' && !isSpoken) {
        ctx.fillStyle = 'rgba(245, 246, 248, 0.62)';
      } else {
        ctx.fillStyle = style.textColor;
      }

      ctx.fillText(token.text, -token.width / 2, 0);

      if (style.preset === 'editorial' && isActive) {
        ctx.shadowBlur = 0;
        ctx.fillStyle = style.accentColor;
        ctx.fillRect(
          -token.width / 2,
          baseFontPx * 0.56,
          token.width,
          Math.max(3, baseFontPx * 0.08)
        );
      }

      ctx.restore();
      cursorX += token.width + spaceWidth;
    });
  });

  ctx.restore();
}

export function drawYouTubeSafeZones(
  ctx: CanvasRenderingContext2D,
  outW: number,
  outH: number
): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.fillStyle = 'rgba(255, 59, 48, 0.10)';
  ctx.setLineDash([6, 6]);
  ctx.lineWidth = 1.5;

  // Top safe margin (status bar + Shorts header)
  const topMargin = outH * 0.1;
  ctx.fillRect(0, 0, outW, topMargin);
  ctx.beginPath();
  ctx.moveTo(0, topMargin);
  ctx.lineTo(outW, topMargin);
  ctx.stroke();

  // Right side YouTube Shorts action rail (Like, Dislike, Comment, Share)
  const rightRailW = outW * 0.16;
  const rightRailTop = outH * 0.48;
  const rightRailBottom = outH * 0.84;
  ctx.fillRect(outW - rightRailW, rightRailTop, rightRailW, rightRailBottom - rightRailTop);
  ctx.strokeRect(outW - rightRailW, rightRailTop, rightRailW, rightRailBottom - rightRailTop);

  // Bottom YouTube Shorts channel & title area
  const bottomMargin = outH * 0.17;
  ctx.fillRect(0, outH - bottomMargin, outW, bottomMargin);
  ctx.beginPath();
  ctx.moveTo(0, outH - bottomMargin);
  ctx.lineTo(outW, outH - bottomMargin);
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
  ctx.font = `500 ${Math.round(outW * 0.028)}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'left';
  ctx.fillText('YOUTUBE SHORTS UI SAFE ZONE', outW * 0.04, outH - bottomMargin + outH * 0.032);
  ctx.restore();
}

export function renderVerticalFrame(params: {
  ctx: CanvasRenderingContext2D;
  media: CanvasImageSource | null;
  srcW: number;
  srcH: number;
  outW: number;
  outH: number;
  framing: FramingConfig;
  currentTime: number;
  activeCue?: CaptionCue;
  captionStyle: CaptionStyle;
  showSafeZones?: boolean;
  subtleMotionOffset?: number;
}): void {
  const {
    ctx,
    media,
    srcW,
    srcH,
    outW,
    outH,
    framing,
    currentTime,
    activeCue,
    captionStyle,
    showSafeZones = false,
    subtleMotionOffset = 0,
  } = params;

  if (media && srcW > 0 && srcH > 0) {
    drawMediaWithFraming(
      ctx,
      media,
      srcW,
      srcH,
      outW,
      outH,
      framing,
      currentTime,
      subtleMotionOffset
    );
  } else {
    ctx.fillStyle = '#0B0C0E';
    ctx.fillRect(0, 0, outW, outH);
  }

  drawAnimatedCaption(ctx, activeCue, currentTime, outW, outH, captionStyle);

  if (showSafeZones) {
    drawYouTubeSafeZones(ctx, outW, outH);
  }
}
