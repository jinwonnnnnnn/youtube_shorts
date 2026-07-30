import { Injectable, Logger } from '@nestjs/common';
import sharp from 'sharp';
import * as fs from 'fs';
import * as path from 'path';

const W = 540;
const H = 960;
const S = W / 1080; // 0.5 — all absolute pixel values scaled by this

const THEME: Record<string, { bg1: string; bg2: string; accent: string; emoji: string }> = {
  'AI & Technology': { bg1: '#080820', bg2: '#12124a', accent: '#7c6fff', emoji: '🤖' },
  'Life Hacks':      { bg1: '#061206', bg2: '#0f2a0f', accent: '#44d444', emoji: '💡' },
  'Quick Facts':     { bg1: '#1a0800', bg2: '#3a1500', accent: '#ff9f00', emoji: '🔥' },
  'Finance Tips':    { bg1: '#040e1c', bg2: '#0a2040', accent: '#2eaaff', emoji: '💰' },
'Funny Stories':   { bg1: '#1a0f00', bg2: '#2e1a00', accent: '#ffcc00', emoji: '😂' },
};

const HIGHLIGHT_PATTERN = /(\d+(?:\.\d+)?(?:%|배|개|시간|분|초|만|억|원|달러)?|핵심|중요|필수|주의|꿀팁|무료|최고|최대|최소)/g;

export interface SubtitleFrame {
  framePath: string;
  start: number;
  end: number;
  isHook?: boolean;
}

function px(n: number): number { return Math.round(n * S); }

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function buildHighlightedText(text: string, accent: string, x: number, y: number, fontSize: number): string {
  const parts: { text: string; highlight: boolean }[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  HIGHLIGHT_PATTERN.lastIndex = 0;

  while ((match = HIGHLIGHT_PATTERN.exec(text)) !== null) {
    if (match.index > lastIndex) parts.push({ text: text.slice(lastIndex, match.index), highlight: false });
    parts.push({ text: match[0], highlight: true });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) parts.push({ text: text.slice(lastIndex), highlight: false });
  if (parts.length === 0) parts.push({ text, highlight: false });

  const spans = parts.map((p) =>
    p.highlight
      ? `<tspan fill="${accent}" font-weight="900">${escapeXml(p.text)}</tspan>`
      : `<tspan>${escapeXml(p.text)}</tspan>`,
  ).join('');

  return `
    <text x="${x}" y="${y}" font-family="'Noto Sans KR','Apple SD Gothic Neo',sans-serif"
      font-size="${fontSize}" font-weight="800" fill="white" text-anchor="middle"
      stroke="black" stroke-width="${px(6)}" paint-order="stroke">${spans}</text>`;
}

function chunkWords(text: string, chunkSize = 4): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += chunkSize) {
    chunks.push(words.slice(i, i + chunkSize).join(' '));
  }
  return chunks.length > 0 ? chunks : [text];
}

@Injectable()
export class ImageService {
  private readonly logger = new Logger(ImageService.name);

  async generateBackground(category: string, title: string, outputDir: string, uploadId: string): Promise<string> {
    const theme = THEME[category] ?? { bg1: '#0a0a0a', bg2: '#1a1a1a', accent: '#ffffff', emoji: '✨' };
    const outPath = path.join(outputDir, `${uploadId}_bg.png`);

    const svg = `
<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.3" y2="1">
      <stop offset="0%" stop-color="${theme.bg1}"/>
      <stop offset="60%" stop-color="${theme.bg2}"/>
      <stop offset="100%" stop-color="${theme.bg1}"/>
    </linearGradient>
    <radialGradient id="glow1" cx="0.8" cy="0.15" r="0.5">
      <stop offset="0%" stop-color="${theme.accent}" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="${theme.accent}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow2" cx="0.1" cy="0.85" r="0.4">
      <stop offset="0%" stop-color="${theme.accent}" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="${theme.accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#glow1)"/>
  <rect width="${W}" height="${H}" fill="url(#glow2)"/>
  <line x1="0" y1="${H * 0.55}" x2="${W}" y2="${H * 0.55}" stroke="${theme.accent}" stroke-width="1" opacity="0.08"/>
</svg>`.trim();

    await sharp(Buffer.from(svg)).png().toFile(outPath);
    return outPath;
  }

  async generateHookFrame(bgPath: string, hookText: string, category: string, outputPath: string): Promise<string> {
    const theme = THEME[category] ?? { accent: '#ffffff', emoji: '✨', bg1: '#000', bg2: '#000' };
    const lines = this.wrapLine(hookText.replace(/#\S+/g, '').trim(), 13);
    const lineH = px(100);
    const fontSize = px(82);
    const emojiSize = px(180);
    const centerY = H * 0.42;

    const textBlocks = lines.map((line, i) =>
      buildHighlightedText(
        line, theme.accent, W / 2,
        centerY - ((lines.length - 1) / 2 - i) * lineH,
        fontSize,
      ),
    ).join('');

    const emojiY = centerY - lines.length * lineH * 0.5 - px(100);

    const svg = `
<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="vignette" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%"   stop-color="black" stop-opacity="0.72"/>
      <stop offset="35%"  stop-color="black" stop-opacity="0.25"/>
      <stop offset="65%"  stop-color="black" stop-opacity="0.30"/>
      <stop offset="100%" stop-color="black" stop-opacity="0.82"/>
    </linearGradient>
    <radialGradient id="emojiGlow" cx="50%" cy="${Math.round(emojiY / H * 100)}%" r="20%">
      <stop offset="0%"   stop-color="${theme.accent}" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="${theme.accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#vignette)"/>
  <rect width="${W}" height="${H}" fill="url(#emojiGlow)"/>
  <text x="${W / 2}" y="${emojiY}" font-size="${emojiSize}" text-anchor="middle" dominant-baseline="middle">${theme.emoji}</text>
  ${textBlocks}
  <rect x="${px(60)}" y="${H - px(300)}" width="${W - px(120)}" height="${px(72)}" rx="${px(36)}"
    fill="${theme.accent}" opacity="0.92"/>
  <text x="${W / 2}" y="${H - px(300) + px(47)}" font-family="'Noto Sans KR',sans-serif"
    font-size="${px(30)}" font-weight="700" fill="black" text-anchor="middle">끝까지 보면 알려드림 👇</text>
</svg>`.trim();

    await sharp(await sharp(bgPath).toBuffer())
      .composite([{ input: Buffer.from(svg), blend: 'over' }])
      .toFile(outputPath);
    return outputPath;
  }

  async generateSubtitleFrame(
    bgPath: string,
    subtitleText: string,
    category: string,
    progress: number,
    outputPath: string,
  ): Promise<string> {
    const theme = THEME[category] ?? { accent: '#ffffff', emoji: '✨', bg1: '#000', bg2: '#000' };
    const progressWidth = Math.round(W * Math.min(progress, 1));
    const lines = this.wrapLine(subtitleText, 12);
    const lineH = px(88);
    const padV = px(36);
    const boxH = lines.length * lineH + padV * 2;
    const boxMargin = px(24);
    // Lower third: above YouTube UI (버튼·채널명 영역 약 280px)
    const boxY = H - boxH - px(290);
    const progressBarH = px(8);
    const progressBarY = boxY - px(18);

    const textElements = lines.map((line, i) =>
      buildHighlightedText(line, theme.accent, W / 2, boxY + padV + px(52) + i * lineH, px(64)),
    ).join('');

    const svg = `
<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bottomFade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%"   stop-color="black" stop-opacity="0"/>
      <stop offset="100%" stop-color="black" stop-opacity="0.65"/>
    </linearGradient>
  </defs>
  <rect x="0" y="${boxY - px(60)}" width="${W}" height="${H - boxY + px(60)}" fill="url(#bottomFade)"/>
  <rect x="${boxMargin}" y="${progressBarY}" width="${W - boxMargin * 2}" height="${progressBarH}"
    fill="white" opacity="0.18" rx="${progressBarH / 2}"/>
  <rect x="${boxMargin}" y="${progressBarY}" width="${Math.max(px(8), progressWidth - boxMargin * 2)}" height="${progressBarH}"
    fill="${theme.accent}" opacity="0.95" rx="${progressBarH / 2}"/>
  <rect x="${boxMargin}" y="${boxY}" width="${W - boxMargin * 2}" height="${boxH}" rx="${px(16)}"
    fill="black" opacity="0.72"/>
  <rect x="${boxMargin}" y="${boxY}" width="${px(5)}" height="${boxH}" rx="${px(2.5)}" fill="${theme.accent}" opacity="0.9"/>
  ${textElements}
</svg>`.trim();

    await sharp(await sharp(bgPath).toBuffer())
      .composite([{ input: Buffer.from(svg), blend: 'over' }])
      .toFile(outputPath);
    return outputPath;
  }

  async generateSubtitleFrames(
    bgPath: string,
    srtPath: string,
    outputDir: string,
    uploadId: string,
    category: string,
    title: string,
    totalDuration: number,
  ): Promise<SubtitleFrame[]> {
    const srtContent = fs.readFileSync(srtPath, 'utf8');
    const rawSubtitles = this.parseSrt(srtContent);
    const frames: SubtitleFrame[] = [];

    const hookPath = path.join(outputDir, `${uploadId}_hook.png`);
    await this.generateHookFrame(bgPath, title, category, hookPath);
    frames.push({ framePath: hookPath, start: 0, end: 1.5, isHook: true });

    const chunks: { text: string; start: number; end: number }[] = [];
    for (const sub of rawSubtitles) {
      const wordChunks = chunkWords(sub.text, 4);
      const duration = sub.end - sub.start;
      const timePerChunk = duration / wordChunks.length;
      wordChunks.forEach((chunk, i) => {
        chunks.push({
          text: chunk,
          start: sub.start + i * timePerChunk,
          end: sub.start + (i + 1) * timePerChunk,
        });
      });
    }

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const progress = chunk.end / totalDuration;
      const framePath = path.join(outputDir, `${uploadId}_sub_${String(i).padStart(4, '0')}.png`);
      await this.generateSubtitleFrame(bgPath, chunk.text, category, progress, framePath);
      frames.push({ framePath, start: chunk.start, end: chunk.end });
    }

    this.logger.log(`총 ${frames.length}개 프레임 생성 완료 (훅 1 + 자막 ${frames.length - 1})`);
    return frames;
  }

  async generateSubtitleFramesFromChunks(
    bgPath: string,
    chunks: { text: string; start: number; end: number }[],
    outputDir: string,
    uploadId: string,
    category: string,
    title: string,
    totalDuration: number,
  ): Promise<SubtitleFrame[]> {
    const frames: SubtitleFrame[] = [];

    const hookPath = path.join(outputDir, `${uploadId}_hook.png`);
    await this.generateHookFrame(bgPath, title, category, hookPath);
    frames.push({ framePath: hookPath, start: 0, end: 1.5, isHook: true });

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const progress = chunk.end / totalDuration;
      const framePath = path.join(outputDir, `${uploadId}_sub_${String(i).padStart(4, '0')}.png`);
      await this.generateSubtitleFrame(bgPath, chunk.text, category, progress, framePath);
      frames.push({ framePath, start: chunk.start, end: chunk.end });
    }

    this.logger.log(`총 ${frames.length}개 프레임 생성 완료 (VTT 기반)`);
    return frames;
  }

  parseSubtitleChunks(srtContent: string, totalDuration: number): { text: string; start: number; end: number }[] {
    const rawSubtitles = this.parseSrt(srtContent);
    const chunks: { text: string; start: number; end: number }[] = [];
    for (const sub of rawSubtitles) {
      const wordChunks = chunkWords(sub.text, 4);
      const duration = sub.end - sub.start;
      const timePerChunk = duration / wordChunks.length;
      wordChunks.forEach((chunk, i) => {
        chunks.push({
          text: chunk,
          start: sub.start + i * timePerChunk,
          end: Math.min(sub.start + (i + 1) * timePerChunk, totalDuration),
        });
      });
    }
    return chunks;
  }

  parseSrt(content: string): { start: number; end: number; text: string }[] {
    return content.trim().split(/\n\n+/).map((block) => {
      const lines = block.split('\n');
      const [startStr, endStr] = (lines[1] ?? '').split(' --> ');
      const text = lines.slice(2).join(' ').trim();
      const toSec = (t = '') => {
        const [h, m, rest = '0'] = t.trim().split(':');
        const [s, ms = '0'] = rest.split(',');
        return +h * 3600 + +m * 60 + +s + +ms / 1000;
      };
      return { start: toSec(startStr), end: toSec(endStr), text };
    }).filter((b) => b.text);
  }

  private wrapLine(text: string, maxChars: number): string[] {
    if (text.length <= maxChars) return [text];
    const lines: string[] = [];
    let current = '';
    for (const char of text) {
      current += char;
      if (current.length >= maxChars && /[\s,。.!?]/.test(char)) {
        lines.push(current.trim());
        current = '';
      }
    }
    if (current.trim()) lines.push(current.trim());
    return lines.length > 0 ? lines : [text];
  }
}
