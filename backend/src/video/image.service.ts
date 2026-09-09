import { Injectable, Logger } from '@nestjs/common';
import sharp from 'sharp';
import * as fs from 'fs';
import * as path from 'path';

const W = 540;
const H = 960;
const S = W / 1080; // 0.5 — all absolute pixel values scaled by this

const THEME: Record<string, { bg1: string; bg2: string; accent: string; emoji: string }> = {
  '유익한영상':       { bg1: '#001408', bg2: '#002a10', accent: '#00c853', emoji: '💡' },
  '이거누구잘못임?':  { bg1: '#1a0015', bg2: '#300025', accent: '#ff3399', emoji: '⚖️' },
  'Funny Stories':    { bg1: '#1a0f00', bg2: '#2e1a00', accent: '#ffcc00', emoji: '😂' },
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

  // xml:space="preserve" — librsvg(sharp)가 tspan 경계 공백을 strip하는 버그 방지
  return `
    <text x="${x}" y="${y}" font-family="'Noto Sans KR','Apple SD Gothic Neo',sans-serif"
      font-size="${fontSize}" font-weight="800" fill="white" text-anchor="middle"
      stroke="black" stroke-width="${px(6)}" paint-order="stroke"
      xml:space="preserve">${spans}</text>`;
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
    const clean = hookText.replace(/#\S+/g, '').trim();
    const lines = this.wrapLine(clean, 11);
    const fontSize = lines.some(l => l.length > 9) ? px(76) : px(86);
    const lineH = fontSize + px(14);
    const totalTextH = lines.length * lineH;
    const centerY = H * 0.46;

    const textBlocks = lines.map((line, i) =>
      buildHighlightedText(
        line, theme.accent, W / 2,
        centerY - totalTextH / 2 + i * lineH + fontSize * 0.8,
        fontSize,
      ),
    ).join('');

    const emojiY = centerY - totalTextH / 2 - px(110);
    const boxY = centerY - totalTextH / 2 - px(20);
    const boxH = totalTextH + px(40);

    const svg = `
<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="vignette" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%"   stop-color="black" stop-opacity="0.80"/>
      <stop offset="30%"  stop-color="black" stop-opacity="0.30"/>
      <stop offset="60%"  stop-color="black" stop-opacity="0.40"/>
      <stop offset="100%" stop-color="black" stop-opacity="0.88"/>
    </linearGradient>
    <linearGradient id="textBox" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%"   stop-color="black" stop-opacity="0"/>
      <stop offset="25%"  stop-color="black" stop-opacity="0.75"/>
      <stop offset="75%"  stop-color="black" stop-opacity="0.75"/>
      <stop offset="100%" stop-color="black" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#vignette)"/>
  <!-- 상단 강조 -->
  <rect x="0" y="0" width="${W}" height="${px(8)}" fill="${theme.accent}"/>
  <!-- 이모지 -->
  <text x="${W / 2}" y="${emojiY}" font-size="${px(160)}" text-anchor="middle" dominant-baseline="auto">${theme.emoji}</text>
  <!-- 제목 배경 박스 -->
  <rect x="0" y="${boxY}" width="${W}" height="${boxH}" fill="url(#textBox)"/>
  <!-- 제목 텍스트 -->
  ${textBlocks}
  <!-- 하단 CTA 버튼 -->
  <rect x="${px(50)}" y="${H - px(290)}" width="${W - px(100)}" height="${px(76)}" rx="${px(38)}"
    fill="${theme.accent}"/>
  <text x="${W / 2}" y="${H - px(290) + px(50)}" font-family="'Noto Sans KR',sans-serif"
    font-size="${px(32)}" font-weight="800" fill="black" text-anchor="middle">끝까지 보면 알려드림 👇</text>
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
    // 줄당 최대 12자 (34px 폰트 기준 12*34=408px < 540px 캔버스), 최대 2줄
    const lines = this.wrapLine(subtitleText, 12).slice(0, 2);
    const fontSize = px(68); // 34px 고정 — 한글 12자 기준 안전하게 캔버스 내 수용
    const lineH = fontSize + px(10);
    const padH = px(28); // 좌우 패딩
    const padV = px(22); // 상하 패딩
    const boxH = lines.length * lineH + padV * 2;
    const boxMargin = px(16);
    const boxY = H - boxH - px(290); // YouTube UI(하단 ~150px) 위
    const progressBarH = px(5);
    const progressBarY = boxY - px(16);

    const textElements = lines.map((line, i) =>
      buildHighlightedText(line, theme.accent, W / 2, boxY + padV + fontSize * 0.88 + i * lineH, fontSize),
    ).join('');

    const svg = `
<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bottomFade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%"   stop-color="black" stop-opacity="0"/>
      <stop offset="100%" stop-color="black" stop-opacity="0.60"/>
    </linearGradient>
  </defs>
  <!-- 하단 페이드 -->
  <rect x="0" y="${boxY - px(70)}" width="${W}" height="${H - boxY + px(70)}" fill="url(#bottomFade)"/>
  <!-- 진행 바 배경 + 진행 -->
  <rect x="${boxMargin}" y="${progressBarY}" width="${W - boxMargin * 2}" height="${progressBarH}"
    fill="white" opacity="0.18" rx="${progressBarH / 2}"/>
  <rect x="${boxMargin}" y="${progressBarY}" width="${Math.max(px(10), progressWidth - boxMargin * 2)}" height="${progressBarH}"
    fill="${theme.accent}" opacity="0.90" rx="${progressBarH / 2}"/>
  <!-- 자막 박스 (장식 바 없음, 깔끔한 반투명 배경) -->
  <rect x="${boxMargin}" y="${boxY}" width="${W - boxMargin * 2}" height="${boxH}" rx="${px(14)}"
    fill="black" opacity="0.65"/>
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
    if (text.replace(/\s/g, '').length <= maxChars) return [text];
    const lines: string[] = [];
    let current = '';
    for (const char of text) {
      current += char;
      const len = current.replace(/\s/g, '').length;
      // 구두점·공백에서 우선 분리
      if (len >= maxChars && /[\s,。.!?，。！？·]/.test(char)) {
        lines.push(current.trim());
        current = '';
      } else if (len > maxChars + 2) {
        // 공백 없는 한글 연속어도 maxChars+2 초과 시 강제 분리 (캔버스 오버플로 방지)
        lines.push(current.trim());
        current = '';
      }
    }
    if (current.trim()) lines.push(current.trim());
    return lines.length > 0 ? lines : [text];
  }
}
