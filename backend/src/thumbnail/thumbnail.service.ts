import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sharp from 'sharp';
import * as path from 'path';

const TW = 1080, TH = 1920;

const THEME: Record<string, { bg1: string; bg2: string; accent: string; emoji: string; badge: string }> = {
  '유익한영상':       { bg1: '#001a08', bg2: '#003010', accent: '#00c853', emoji: '💡', badge: '꿀팁 정보' },
  '이거누구잘못임?':  { bg1: '#1a0015', bg2: '#300025', accent: '#ff3399', emoji: '⚖️', badge: '판결해줘' },
  'Funny Stories':    { bg1: '#181000', bg2: '#2a1c00', accent: '#ffd600', emoji: '😂', badge: '웃긴썰 실화' },
};

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function wrapTitle(raw: string, maxChars = 11): string[] {
  const title = raw.replace(/#\S+/g, '').trim();
  // 물음표/느낌표 뒤에서 자르기 우선
  const lines: string[] = [];
  let cur = '';
  for (const ch of [...title]) {
    cur += ch;
    if (cur.length >= maxChars && /[\s?!？！。,，]/.test(ch)) {
      lines.push(cur.trim());
      cur = '';
    }
  }
  if (cur.trim()) lines.push(cur.trim());
  return lines.length ? lines.slice(0, 4) : [title.slice(0, 22)];
}

@Injectable()
export class ThumbnailService {
  private readonly logger = new Logger(ThumbnailService.name);
  private readonly outputDir: string;

  constructor(private readonly config: ConfigService) {
    this.outputDir = config.get('VIDEO_OUTPUT_DIR', './generated/videos');
  }

  async generate(title: string, category: string, uploadId: string): Promise<string> {
    const theme = THEME[category] ?? { bg1: '#0a0a0a', bg2: '#1a1a1a', accent: '#ffffff', emoji: '✨', badge: 'SHORTS' };
    const outPath = path.join(this.outputDir, `${uploadId}_thumb.jpg`);

    const lines = wrapTitle(title);
    const fontSize = lines.some(l => l.length > 10) ? 108 : 124;
    const lineH = fontSize + 24;
    const blockH = lines.length * lineH;
    const blockY = TH * 0.34;

    const textEls = lines.map((line, i) => {
      const y = blockY + i * lineH + fontSize;
      return `
      <text x="${TW / 2}" y="${y}"
        font-family="'Noto Sans KR',sans-serif"
        font-size="${fontSize}" font-weight="900"
        fill="white" text-anchor="middle"
        stroke="#000" stroke-width="14" paint-order="stroke"
        letter-spacing="-2">${esc(line)}</text>`;
    }).join('');

    // 제목 블록 배경 (가독성)
    const boxPad = 40;
    const boxY = blockY - boxPad;
    const boxH = blockH + boxPad * 2;

    const svg = `<svg width="${TW}" height="${TH}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.2" y2="1">
      <stop offset="0%" stop-color="${theme.bg1}"/>
      <stop offset="50%" stop-color="${theme.bg2}"/>
      <stop offset="100%" stop-color="${theme.bg1}"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="45%" r="52%">
      <stop offset="0%" stop-color="${theme.accent}" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="${theme.accent}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="boxGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#000" stop-opacity="0.0"/>
      <stop offset="30%" stop-color="#000" stop-opacity="0.72"/>
      <stop offset="70%" stop-color="#000" stop-opacity="0.72"/>
      <stop offset="100%" stop-color="#000" stop-opacity="0.0"/>
    </linearGradient>
  </defs>

  <!-- 배경 -->
  <rect width="${TW}" height="${TH}" fill="url(#bg)"/>
  <rect width="${TW}" height="${TH}" fill="url(#glow)"/>

  <!-- 상단 강조선 -->
  <rect x="0" y="0" width="${TW}" height="18" fill="${theme.accent}"/>

  <!-- 대형 이모지 -->
  <text x="${TW / 2}" y="${blockY - 80}"
    font-size="280" text-anchor="middle" dominant-baseline="auto">${theme.emoji}</text>

  <!-- 제목 텍스트 배경 -->
  <rect x="0" y="${boxY}" width="${TW}" height="${boxH}" fill="url(#boxGrad)"/>

  <!-- 제목 텍스트 -->
  ${textEls}

  <!-- 배지 (카테고리) -->
  <rect x="${TW / 2 - 200}" y="${blockY + blockH + 36}"
    width="400" height="72" rx="36"
    fill="${theme.accent}"/>
  <text x="${TW / 2}" y="${blockY + blockH + 86}"
    font-family="'Noto Sans KR',sans-serif"
    font-size="38" font-weight="800"
    fill="#000" text-anchor="middle">${esc(theme.badge)}</text>

  <!-- 하단 강조선 -->
  <rect x="0" y="${TH - 18}" width="${TW}" height="18" fill="${theme.accent}"/>

  <!-- 하단 CTA -->
  <text x="${TW / 2}" y="${TH - 52}"
    font-family="'Noto Sans KR',sans-serif"
    font-size="40" font-weight="700"
    fill="${theme.accent}" text-anchor="middle"
    opacity="0.9">끝까지 보면 알려드림 👇</text>
</svg>`;

    await sharp(Buffer.from(svg)).resize(TW, TH).jpeg({ quality: 95 }).toFile(outPath);
    this.logger.log(`썸네일 생성: ${outPath}`);
    return outPath;
  }
}
