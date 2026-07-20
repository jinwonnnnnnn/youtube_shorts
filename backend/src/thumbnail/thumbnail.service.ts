import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sharp from 'sharp';
import * as path from 'path';

const TW = 1080, TH = 1920;

const THEME: Record<string, { bg1: string; bg2: string; accent: string; emoji: string }> = {
  'AI & Technology':  { bg1: '#080820', bg2: '#12124a', accent: '#7c6fff', emoji: '🤖' },
  'Finance Tips':     { bg1: '#040e1c', bg2: '#0a2040', accent: '#2eaaff', emoji: '💰' },
  'Health & Fitness': { bg1: '#140814', bg2: '#2a103a', accent: '#ff2e85', emoji: '💪' },
  'Life Hacks':       { bg1: '#061206', bg2: '#0f2a0f', accent: '#44d444', emoji: '💡' },
  'Quick Facts':      { bg1: '#1a0800', bg2: '#3a1500', accent: '#ff9f00', emoji: '🔥' },
};

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function wrapTitle(title: string, maxChars = 10): string[] {
  const clean = title.replace(/#\S+/g, '').trim();
  const chars = [...clean];
  const lines: string[] = [];
  let cur = '';
  for (const ch of chars) {
    cur += ch;
    if (cur.length >= maxChars && /[\s,。.!?]/.test(ch)) {
      lines.push(cur.trim()); cur = '';
    }
  }
  if (cur.trim()) lines.push(cur.trim());
  return lines.length ? lines : [clean];
}

@Injectable()
export class ThumbnailService {
  private readonly logger = new Logger(ThumbnailService.name);
  private readonly outputDir: string;

  constructor(private readonly config: ConfigService) {
    this.outputDir = config.get('VIDEO_OUTPUT_DIR', './generated/videos');
  }

  async generate(title: string, category: string, uploadId: string): Promise<string> {
    const theme = THEME[category] ?? { bg1: '#0a0a0a', bg2: '#1a1a1a', accent: '#ffffff', emoji: '✨' };
    const outPath = path.join(this.outputDir, `${uploadId}_thumb.jpg`);
    const lines = wrapTitle(title);
    const lineH = 130;
    const totalH = lines.length * lineH;
    const startY = TH / 2 - totalH / 2;

    const textEls = lines.map((line, i) => `
      <text x="${TW / 2}" y="${startY + i * lineH + 100}"
        font-family="'Noto Sans KR',sans-serif" font-size="96" font-weight="900"
        fill="white" text-anchor="middle"
        stroke="black" stroke-width="10" paint-order="stroke">${esc(line)}</text>`).join('');

    const svg = `<svg width="${TW}" height="${TH}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.3" y2="1">
      <stop offset="0%" stop-color="${theme.bg1}"/>
      <stop offset="100%" stop-color="${theme.bg2}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.45" r="0.55">
      <stop offset="0%" stop-color="${theme.accent}" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="${theme.accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${TW}" height="${TH}" fill="url(#bg)"/>
  <rect width="${TW}" height="${TH}" fill="url(#glow)"/>
  <rect x="0" y="0" width="${TW}" height="14" fill="${theme.accent}"/>
  <rect x="0" y="14" width="${TW}" height="6" fill="${theme.accent}" opacity="0.4"/>
  <rect x="0" y="${TH - 14}" width="${TW}" height="14" fill="${theme.accent}"/>
  <rect x="60" y="90" width="480" height="78" rx="39" fill="${theme.accent}" opacity="0.92"/>
  <text x="300" y="143" font-family="'Noto Sans KR',sans-serif" font-size="40" font-weight="700"
    fill="white" text-anchor="middle">${theme.emoji}  ${esc(category)}</text>
  <text x="${TW / 2}" y="${startY - 40}" font-size="240" text-anchor="middle">${theme.emoji}</text>
  ${textEls}
  <rect x="${TW / 2 - 240}" y="${TH - 230}" width="480" height="90" rx="45" fill="${theme.accent}"/>
  <text x="${TW / 2}" y="${TH - 170}" font-family="'Noto Sans KR',sans-serif" font-size="42" font-weight="800"
    fill="white" text-anchor="middle">지금 바로 확인 👇</text>
  <text x="${TW - 70}" y="${TH - 65}" font-family="'Noto Sans KR',sans-serif" font-size="36" font-weight="700"
    fill="${theme.accent}" text-anchor="end" opacity="0.85">#Shorts</text>
</svg>`;

    await sharp(Buffer.from(svg)).resize(TW, TH).jpeg({ quality: 93 }).toFile(outPath);
    this.logger.log(`썸네일 생성: ${outPath}`);
    return outPath;
  }
}
