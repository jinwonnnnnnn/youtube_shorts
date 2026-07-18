import { Injectable, Logger } from '@nestjs/common';
import sharp from 'sharp';
import * as fs from 'fs';
import * as path from 'path';

const W = 1080;
const H = 1920;

const THEME: Record<string, { bg1: string; bg2: string; accent: string; emoji: string }> = {
  'AI & Technology': { bg1: '#080820', bg2: '#12124a', accent: '#7c6fff', emoji: '🤖' },
  'Life Hacks':      { bg1: '#061206', bg2: '#0f2a0f', accent: '#44d444', emoji: '💡' },
  'Quick Facts':     { bg1: '#1a0800', bg2: '#3a1500', accent: '#ff9f00', emoji: '🔥' },
  'Finance Tips':    { bg1: '#040e1c', bg2: '#0a2040', accent: '#2eaaff', emoji: '💰' },
  'Health & Fitness':{ bg1: '#140814', bg2: '#2a103a', accent: '#ff2e85', emoji: '💪' },
};

// 숫자, % 등 강조할 패턴
const HIGHLIGHT_PATTERN = /(\d+(?:\.\d+)?(?:%|배|개|시간|분|초|만|억|원|달러)?|핵심|중요|필수|주의|꿀팁|무료|최고|최대|최소)/g;

export interface SubtitleFrame {
  framePath: string;
  start: number;
  end: number;
  isHook?: boolean;
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

// 텍스트를 하이라이트 spans으로 분리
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

  // 전체를 한 줄로 - 하이라이트는 색상만 변경
  const spans = parts.map((p) =>
    p.highlight
      ? `<tspan fill="${accent}" font-weight="900">${escapeXml(p.text)}</tspan>`
      : `<tspan>${escapeXml(p.text)}</tspan>`,
  ).join('');

  return `
    <text x="${x}" y="${y}" font-family="'Apple SD Gothic Neo','Noto Sans KR',sans-serif"
      font-size="${fontSize}" font-weight="800" fill="white" text-anchor="middle"
      stroke="black" stroke-width="6" paint-order="stroke">${spans}</text>`;
}

// 단어 청크로 분리 (2~4단어)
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

  // ─── 배경 기본 이미지 (노이즈 텍스처 + 그라디언트) ──────────────────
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
    <filter id="noise">
      <feTurbulence type="fractalNoise" baseFrequency="0.65" numOctaves="3" stitchTiles="stitch" result="noise"/>
      <feColorMatrix type="saturate" values="0" in="noise" result="grayNoise"/>
      <feBlend in="SourceGraphic" in2="grayNoise" mode="overlay" result="blend"/>
      <feComposite in="blend" in2="SourceGraphic" operator="in"/>
    </filter>
  </defs>

  <!-- 기본 배경 -->
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <!-- 노이즈 텍스처 오버레이 -->
  <rect width="${W}" height="${H}" fill="url(#bg)" filter="url(#noise)" opacity="0.08"/>
  <!-- 빛나는 원형 글로우 -->
  <rect width="${W}" height="${H}" fill="url(#glow1)"/>
  <rect width="${W}" height="${H}" fill="url(#glow2)"/>
  <!-- 격자 패턴 장식 -->
  <line x1="0" y1="${H * 0.55}" x2="${W}" y2="${H * 0.55}" stroke="${theme.accent}" stroke-width="1" opacity="0.08"/>
  <line x1="0" y1="${H * 0.58}" x2="${W}" y2="${H * 0.58}" stroke="${theme.accent}" stroke-width="0.5" opacity="0.05"/>
</svg>`.trim();

    await sharp(Buffer.from(svg)).png().toFile(outPath);
    return outPath;
  }

  // ─── 훅 전용 첫 프레임 (2초, 전체화면 빅 텍스트) ────────────────────
  async generateHookFrame(bgPath: string, hookText: string, category: string, outputPath: string): Promise<string> {
    const theme = THEME[category] ?? { accent: '#ffffff', emoji: '✨', bg1: '#000', bg2: '#000' };
    const lines = this.wrapLine(hookText.replace(/#\S+/g, '').trim(), 14);

    const textBlocks = lines.map((line, i) =>
      buildHighlightedText(line, theme.accent, W / 2, H / 2 - (lines.length - 1) * 55 + i * 110, 88),
    ).join('');

    const svg = `
<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <!-- 어두운 오버레이 -->
  <rect width="${W}" height="${H}" fill="black" opacity="0.55"/>
  <!-- 이모지 (대형) -->
  <text x="${W / 2}" y="${H / 2 - lines.length * 60 - 80}" font-size="160" text-anchor="middle">${theme.emoji}</text>
  <!-- 훅 텍스트 -->
  ${textBlocks}
  <!-- 하단 안내 -->
  <text x="${W / 2}" y="${H - 220}" font-family="sans-serif" font-size="38" fill="${theme.accent}"
    text-anchor="middle" opacity="0.8">계속 보면 알려드림 👇</text>
</svg>`.trim();

    await sharp(await sharp(bgPath).toBuffer())
      .composite([{ input: Buffer.from(svg), blend: 'over' }])
      .toFile(outputPath);
    return outputPath;
  }

  // ─── 자막 프레임 (진행 바 + 하이라이트 자막) ─────────────────────────
  async generateSubtitleFrame(
    bgPath: string,
    subtitleText: string,
    category: string,
    progress: number, // 0.0 ~ 1.0
    outputPath: string,
  ): Promise<string> {
    const theme = THEME[category] ?? { accent: '#ffffff', emoji: '✨', bg1: '#000', bg2: '#000' };
    const progressWidth = Math.round(W * Math.min(progress, 1));
    const lines = this.wrapLine(subtitleText, 18);
    const lineH = 90;
    const boxH = lines.length * lineH + 50;
    const boxY = H - boxH - 120;

    const textElements = lines.map((line, i) =>
      buildHighlightedText(line, theme.accent, W / 2, boxY + 55 + i * lineH, 66),
    ).join('');

    const svg = `
<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <!-- 상단 진행 바 배경 -->
  <rect x="0" y="0" width="${W}" height="10" fill="white" opacity="0.15"/>
  <!-- 진행 바 -->
  <rect x="0" y="0" width="${progressWidth}" height="10" fill="${theme.accent}" opacity="0.9" rx="0"/>
  <!-- 진행 바 글로우 -->
  <rect x="${Math.max(0, progressWidth - 40)}" y="0" width="40" height="10" fill="white" opacity="0.4"/>

  <!-- 자막 배경 (반투명) -->
  <rect x="30" y="${boxY - 10}" width="${W - 60}" height="${boxH}" rx="20"
    fill="black" opacity="0.78"/>
  <!-- 자막 좌측 액센트 라인 -->
  <rect x="30" y="${boxY - 10}" width="6" height="${boxH}" rx="3" fill="${theme.accent}"/>

  <!-- 자막 텍스트 (하이라이트 포함) -->
  ${textElements}
</svg>`.trim();

    await sharp(await sharp(bgPath).toBuffer())
      .composite([{ input: Buffer.from(svg), blend: 'over' }])
      .toFile(outputPath);
    return outputPath;
  }

  // ─── SRT + 자막 프레임 시퀀스 생성 ──────────────────────────────────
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

    // 훅 프레임 (첫 1.5초)
    const hookPath = path.join(outputDir, `${uploadId}_hook.png`);
    await this.generateHookFrame(bgPath, title, category, hookPath);
    frames.push({ framePath: hookPath, start: 0, end: 1.5, isHook: true });

    // 자막을 단어 청크(3~4단어)로 세분화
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

    // 자막 프레임 생성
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
}
