import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sharp from 'sharp';
import * as path from 'path';
import * as fs from 'fs';

const TW = 1080, TH = 1920;

// Twemoji SVG 디렉토리 (video 모듈과 공유, nest-cli assets로 dist에 복사됨)
const REACTIONS_DIR = path.join(__dirname, '..', 'video', 'reactions');

const THEME: Record<string, { bg1: string; bg2: string; accent: string; emojiFile: string; badge: string }> = {
  '유익한영상':       { bg1: '#001a08', bg2: '#003010', accent: '#00c853', emojiFile: '1f4a1.svg', badge: '꿀팁 정보' },
  '이거누구잘못임?':  { bg1: '#0e0c14', bg2: '#1c1428', accent: '#a855f7', emojiFile: '1f914.svg', badge: '판결해줘' },
  'Funny Stories':    { bg1: '#0c0c14', bg2: '#181828', accent: '#f59e0b', emojiFile: '1f602.svg', badge: '웃긴썰 실화' },
};

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// 이모지·기호 제거 (서버에 컬러 이모지 폰트 없음 → tofu 박스 방지)
const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}\u{FE00}-\u{FE0F}\u{200D}]/gu;

function stripEmoji(s: string): string {
  return s.replace(EMOJI_RE, '').replace(/\s+/g, ' ').trim();
}

// 그리디 워드랩 — 공백 제외 글자 수 기준으로 줄당 maxChars 이하 보장 (캔버스 오버플로 방지)
function wrapTitle(raw: string, maxChars = 10): string[] {
  const title = stripEmoji(raw.replace(/#\S+/g, ''));
  const words = title.split(' ').filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const candidate = cur ? `${cur} ${w}` : w;
    if (cur && candidate.replace(/\s/g, '').length > maxChars) {
      lines.push(cur);
      cur = w;
    } else {
      cur = candidate;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines.slice(0, 4) : [title.slice(0, 20)];
}

@Injectable()
export class ThumbnailService {
  private readonly logger = new Logger(ThumbnailService.name);
  private readonly outputDir: string;

  constructor(private readonly config: ConfigService) {
    this.outputDir = config.get('VIDEO_OUTPUT_DIR', './generated/videos');
  }

  async generate(title: string, category: string, uploadId: string): Promise<string> {
    const theme = THEME[category] ?? { bg1: '#0a0a0a', bg2: '#1a1a1a', accent: '#ffffff', emojiFile: '', badge: 'SHORTS' };
    const outPath = path.join(this.outputDir, `${uploadId}_thumb.jpg`);

    // Twemoji PNG 합성 준비 (서버에 컬러 이모지 폰트 없음 → SVG 직접 합성)
    const emojiSize = 320;
    const emojiLeft = Math.round((TW - emojiSize) / 2);
    const blockYForEmoji = TH * 0.34;
    const emojiTop = Math.round(blockYForEmoji - 80 - emojiSize + 40);
    const emojiPath = theme.emojiFile ? path.join(REACTIONS_DIR, theme.emojiFile) : '';

    const lines = wrapTitle(title, 9);
    const maxLineLen = Math.max(...lines.map((l) => l.replace(/\s/g, '').length));
    const fontSize = maxLineLen > 7 ? 104 : 118;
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

  <!-- 대형 이모지는 Twemoji PNG로 합성 (아래 composite 단계) -->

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
    opacity="0.9">끝까지 보면 알려드림 ▼</text>
</svg>`;

    const base = sharp(Buffer.from(svg)).resize(TW, TH);

    // Twemoji 이모지 합성 (SVG 폰트 깨짐 방지)
    if (emojiPath && fs.existsSync(emojiPath)) {
      try {
        const emojiPng = await sharp(emojiPath).resize(emojiSize, emojiSize).png().toBuffer();
        base.composite([{ input: emojiPng, left: emojiLeft, top: Math.max(30, emojiTop) }]);
      } catch (e) {
        this.logger.warn(`썸네일 이모지 합성 실패 (무시): ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    await base.jpeg({ quality: 95 }).toFile(outPath);
    this.logger.log(`썸네일 생성: ${outPath}`);
    return outPath;
  }
}
