import { Injectable, Logger } from '@nestjs/common';
import sharp, { type OverlayOptions } from 'sharp';
import * as fs from 'fs';
import * as path from 'path';

const REACTIONS_DIR = path.join(__dirname, 'reactions');

const REACTION_MAP: Record<string, string[]> = {
  'Funny Stories': ['1f602.svg', '1f923.svg', '1f605.svg', '1f480.svg'],
  '이거누구잘못임?': ['1f914.svg', '1f633.svg', '1f644.svg', '1f624.svg'],
};

// 커뮤니티 스타일 설정
const COMMUNITY_CONFIG: Record<string, {
  boardName: string; headerBg: string; tag: string; reactionLabel: string;
}> = {
  'Funny Stories':    { boardName: '웃긴썰 게시판', headerBg: '#1c2234', tag: '유머', reactionLabel: '추천' },
  '이거누구잘못임?':   { boardName: '연애/판결 게시판', headerBg: '#2d1b4e', tag: '판결썰', reactionLabel: '공감' },
};

const FAKE_COMMENTS: Record<string, string[]> = {
  'Funny Stories': [
    'ㄹㅇ 진짜임?? 나도 비슷한 거 겪었는데',
    '아 이거 보고 빵터짐 ㅋㅋㅋ',
    '레전드 ㅋㅋ 진짜 어이없네',
    '나도 저런 사람 봤는데 공감 100%',
    '이거 실화면 진짜 황당하겠다 ㅋㅋ',
    '어 나도 이런 거 겪었음 ㅋㅋ',
  ],
  '이거누구잘못임?': [
    '이건 상대방이 잘못한 거 아님?',
    '솔직히 둘 다 잘못인 것 같은데..',
    '이건 명백하게 상대방 잘못임 ㅇㅇ',
    '아 이거 완전 공감 나도 당한 경험 있음',
    '어 이건 생각해보니 좀 복잡한 문제같은데',
    '여기 있는 사람들 의견이 궁금하다',
  ],
};

const W = 540;
const H = 960;
const S = W / 1080; // 0.5 — all absolute pixel values scaled by this

const THEME: Record<string, { bg1: string; bg2: string; accent: string; emoji: string }> = {
  '유익한영상':       { bg1: '#001408', bg2: '#002a10', accent: '#00c853', emoji: '💡' },
  '이거누구잘못임?':  { bg1: '#08080f', bg2: '#12121f', accent: '#ff3399', emoji: '⚖️' },
  'Funny Stories':    { bg1: '#090909', bg2: '#111111', accent: '#ffcc00', emoji: '😂' },
};

// 텍스트 중심 스타일 카테고리 (Pexels 불필요)
export const STORY_CATEGORIES = ['Funny Stories', '이거누구잘못임?'];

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

  // 커뮤니티 게시글 가짜 메타데이터 (제목 해시 기반으로 일관성 유지)
  private communityMeta(seed: string, category: string) {
    let h = 0;
    for (let i = 0; i < seed.length; i++) h = (Math.imul(31, h) + seed.charCodeAt(i)) | 0;
    h = Math.abs(h);
    const views = 8000 + (h % 42000);
    const likes = Math.floor(views * (0.07 + (h % 80) / 1000));
    const comments = Math.floor(views * (0.02 + (h % 40) / 2000));
    const fmt = (n: number) => n >= 10000 ? `${(n / 10000).toFixed(1)}만` : n.toLocaleString('ko-KR');
    const ipBase = 170 + (h % 55);
    const pool = FAKE_COMMENTS[category] ?? FAKE_COMMENTS['Funny Stories'];
    return {
      views: fmt(views), likes: fmt(likes), comments: fmt(comments),
      username: `ㅇㅇ (${ipBase}.xxx)`,
      cmt1: pool[h % pool.length],
      cmt2: pool[(h + 2) % pool.length],
    };
  }

  // 카테고리에 맞는 반응 이모지 파일을 랜덤 선택 (없으면 null)
  private pickReactionFile(category: string): string | null {
    const list = REACTION_MAP[category];
    if (!list?.length) return null;
    const file = list[Math.floor(Math.random() * list.length)];
    const fullPath = path.join(REACTIONS_DIR, file);
    return fs.existsSync(fullPath) ? fullPath : null;
  }

  // SVG 이모지 → PNG 버퍼 (size px × size px)
  private async reactionToPng(svgPath: string, size: number): Promise<Buffer> {
    return sharp(svgPath).resize(size, size).png().toBuffer();
  }

  async generateBackground(category: string, title: string, outputDir: string, uploadId: string): Promise<string> {
    const theme = THEME[category] ?? { bg1: '#0a0a0a', bg2: '#1a1a1a', accent: '#ffffff', emoji: '✨' };
    const outPath = path.join(outputDir, `${uploadId}_bg.png`);
    const isStory = STORY_CATEGORIES.includes(category);

    const svg = isStory ? `
<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${W}" height="${H}" fill="white"/>
</svg>`.trim() : `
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
    const isStory = STORY_CATEGORIES.includes(category);

    if (isStory) {
      const meta = this.communityMeta(clean, category);
      const isJudge = category === '이거누구잘못임?';
      const tagText = isJudge ? '판결썰' : '유머';
      const tagColor = isJudge ? '#7c3aed' : '#ea580c';
      const accentColor = isJudge ? '#7c3aed' : '#ea580c';

      const padX = px(20);
      const padTop = px(20);

      // 카테고리 태그 pill
      const tagFs = px(22);
      const tagPadX = px(14); const tagPadY = px(8);
      const tagH = tagFs + tagPadY * 2;
      const tagW = px(tagText === '판결썰' ? 70 : 48);
      const tagY = padTop;
      const tagEnd = tagY + tagH;

      // 제목
      const titleLines = this.wrapLine(clean, 14).slice(0, 2);
      const titleFs = px(56);
      const titleLH = titleFs + px(10);
      const titleStartY = tagEnd + px(16);
      const titleBlockH = titleLines.length * titleLH;

      // 메타 + 구분선
      const metaY = titleStartY + titleBlockH + px(14);
      const divY = metaY + px(24);
      const headerEnd = divY + px(12);

      // 이모지 (콘텐츠 중앙, 보따리 featured image)
      const emojiSize = px(420);
      const ctaY = H - px(60);
      const contentH = ctaY - px(40) - headerEnd;
      const emojiTop = headerEnd + Math.round((contentH - emojiSize) / 2) - px(20);
      const emojiLeft = Math.round((W - emojiSize) / 2);

      const titleTexts = titleLines.map((line, i) => `
  <text x="${padX}" y="${titleStartY + (i + 1) * titleLH - px(6)}"
    font-family="'Noto Sans KR','Apple SD Gothic Neo',sans-serif"
    font-size="${titleFs}" font-weight="800" fill="#111111" letter-spacing="-0.5">${escapeXml(line)}</text>`).join('');

      const svg = `
<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${W}" height="${H}" fill="#fafafa"/>
  <rect x="${padX}" y="${tagY}" width="${tagW}" height="${tagH}" rx="${tagH / 2}" fill="${tagColor}"/>
  <text x="${padX + tagPadX}" y="${tagY + tagPadY + tagFs - px(2)}"
    font-family="'Noto Sans KR',sans-serif" font-size="${tagFs}" font-weight="700" fill="white">${tagText}</text>
  ${titleTexts}
  <text x="${padX}" y="${metaY}"
    font-family="'Noto Sans KR',sans-serif"
    font-size="${px(20)}" fill="#9ca3af">${escapeXml(meta.username)} · 조회 ${meta.views} · 댓글 ${meta.comments}</text>
  <rect x="${padX}" y="${divY}" width="${W - padX * 2}" height="1" fill="#e5e7eb"/>
  <text x="${W / 2}" y="${ctaY}"
    font-family="'Noto Sans KR',sans-serif"
    font-size="${px(24)}" font-weight="700" fill="${accentColor}" text-anchor="middle">${isJudge ? '댓글로 판결해주세요 ▼' : '끝까지 봐야 됨 ▼'}</text>
</svg>`.trim();

      const composites: OverlayOptions[] = [{ input: Buffer.from(svg), blend: 'over' }];
      const reactionFile = this.pickReactionFile(category);
      if (reactionFile) {
        try {
          const reactionPng = await this.reactionToPng(reactionFile, emojiSize);
          composites.push({
            input: reactionPng,
            left: emojiLeft,
            top: Math.max(headerEnd + px(8), emojiTop),
            blend: 'over',
          });
        } catch (e) {
          this.logger.warn(`반응 이모지 합성 실패: ${e}`);
        }
      }

      await sharp(await sharp(bgPath).toBuffer())
        .composite(composites)
        .toFile(outputPath);
      return outputPath;
    }

    // 기존 footage 스타일 후크
    const lines = this.wrapLine(clean, 11);
    const fontSize = lines.some(l => l.length > 9) ? px(76) : px(86);
    const lineH = fontSize + px(14);
    const totalTextH = lines.length * lineH;
    const centerY = H * 0.46;
    const textBlocks = lines.map((line, i) =>
      buildHighlightedText(line, theme.accent, W / 2, centerY - totalTextH / 2 + i * lineH + fontSize * 0.8, fontSize),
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
  <rect x="0" y="0" width="${W}" height="${px(8)}" fill="${theme.accent}"/>
  <text x="${W / 2}" y="${emojiY}" font-size="${px(160)}" text-anchor="middle" dominant-baseline="auto">${theme.emoji}</text>
  <rect x="0" y="${boxY}" width="${W}" height="${boxH}" fill="url(#textBox)"/>
  ${textBlocks}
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
    reactionFile?: string | null,
    videoTitle?: string,
  ): Promise<string> {
    const theme = THEME[category] ?? { accent: '#ffffff', emoji: '✨', bg1: '#000', bg2: '#000' };
    const progressWidth = Math.round(W * Math.min(progress, 1));
    const isStory = STORY_CATEGORIES.includes(category);
    const boxMargin = px(16);
    const progressBarH = px(5);

    if (isStory) {
      const cleanTitle = (videoTitle ?? subtitleText).replace(/#\S+/g, '').trim();
      const meta = this.communityMeta(cleanTitle, category);
      const isJudge = category === '이거누구잘못임?';
      const tagColor = isJudge ? '#7c3aed' : '#ea580c';
      const tagText = isJudge ? '판결썰' : '유머';

      const padX = px(20);

      // ── 슬림 헤더 ───────────────────────────────
      const hTitleFs = px(36);
      const hTitleLH = hTitleFs + px(6);
      const headerTitleLines = this.wrapLine(cleanTitle, 16).slice(0, 2);
      const headerTitleH = headerTitleLines.length * hTitleLH;
      const tagH = px(24); const tagW = px(tagText === '판결썰' ? 70 : 48);
      const tagY = px(10);
      const tagEnd = tagY + tagH + px(8);
      const hMetaY = tagEnd + headerTitleH + px(10);
      const hDivY = hMetaY + px(18);
      const headerEnd = hDivY + px(10);

      const headerTitleTexts = headerTitleLines.map((line, i) => `
  <text x="${padX}" y="${tagEnd + (i + 1) * hTitleLH - px(4)}"
    font-family="'Noto Sans KR','Apple SD Gothic Neo',sans-serif"
    font-size="${hTitleFs}" font-weight="800" fill="#111111" letter-spacing="-0.3">${escapeXml(line)}</text>`).join('');

      // ── 본문 자막 (인용구 스타일) ────────────────
      const bodyLines = this.wrapLine(subtitleText, 11).slice(0, 3);
      const bodyFs = px(68);
      const bodyLH = bodyFs + px(16);
      const bodyBlockH = bodyLines.length * bodyLH;
      const progBarY = H - px(32);
      const contentZoneH = progBarY - px(20) - headerEnd;
      const bodyTopY = headerEnd + Math.round((contentZoneH - bodyBlockH) / 2);

      // 큰 여는 따옴표 (배경 장식)
      const quoteDecorY = bodyTopY - px(10);
      const quoteFs = px(120);

      const bodyTexts = bodyLines.map((line, i) => `
  <text x="${W / 2}" y="${bodyTopY + i * bodyLH + bodyFs * 0.88}"
    font-family="'Noto Sans KR','Apple SD Gothic Neo',sans-serif"
    font-size="${bodyFs}" font-weight="800" fill="#111111" text-anchor="middle"
    letter-spacing="-0.5">${escapeXml(line)}</text>`).join('');

      const progW = Math.max(px(12), Math.round((W - padX * 2) * Math.min(progress, 1)));

      const svg = `
<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${W}" height="${H}" fill="#fafafa"/>
  <rect x="${padX}" y="${tagY}" width="${tagW}" height="${tagH}" rx="${tagH / 2}" fill="${tagColor}"/>
  <text x="${padX + px(10)}" y="${tagY + tagH - px(4)}"
    font-family="'Noto Sans KR',sans-serif" font-size="${px(18)}" font-weight="700" fill="white">${tagText}</text>
  ${headerTitleTexts}
  <text x="${padX}" y="${hMetaY}"
    font-family="'Noto Sans KR',sans-serif"
    font-size="${px(18)}" fill="#9ca3af">${escapeXml(meta.username)} · 조회 ${meta.views}</text>
  <rect x="${padX}" y="${hDivY}" width="${W - padX * 2}" height="1" fill="#e5e7eb"/>
  <text x="${padX - px(4)}" y="${quoteDecorY + quoteFs * 0.8}"
    font-family="Georgia,serif" font-size="${quoteFs}" fill="#f3f4f6" font-weight="900"
    dominant-baseline="auto">“</text>
  ${bodyTexts}
  <rect x="${padX}" y="${progBarY}" width="${W - padX * 2}" height="${progressBarH}"
    fill="#e5e7eb" rx="${progressBarH / 2}"/>
  <rect x="${padX}" y="${progBarY}" width="${progW}" height="${progressBarH}"
    fill="${tagColor}" rx="${progressBarH / 2}"/>
</svg>`.trim();

      const composites: OverlayOptions[] = [{ input: Buffer.from(svg), blend: 'over' }];

      if (reactionFile) {
        const stickerSize = px(90);
        try {
          const reactionPng = await this.reactionToPng(reactionFile, stickerSize);
          composites.push({
            input: reactionPng,
            left: W - stickerSize - px(12),
            top: headerEnd + px(12),
            blend: 'over',
          });
        } catch (e) {
          this.logger.warn(`반응 이모지 합성 실패: ${e}`);
        }
      }

      await sharp(await sharp(bgPath).toBuffer())
        .composite(composites)
        .toFile(outputPath);
      return outputPath;
    }

    // 기존 footage 스타일 (유익한영상 등)
    const lines = this.wrapLine(subtitleText, 12).slice(0, 2);
    const fontSize = px(68);
    const lineH = fontSize + px(10);
    const padV = px(22);
    const boxH = lines.length * lineH + padV * 2;
    const boxY = H - boxH - px(290);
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
  <rect x="0" y="${boxY - px(70)}" width="${W}" height="${H - boxY + px(70)}" fill="url(#bottomFade)"/>
  <rect x="${boxMargin}" y="${progressBarY}" width="${W - boxMargin * 2}" height="${progressBarH}"
    fill="white" opacity="0.18" rx="${progressBarH / 2}"/>
  <rect x="${boxMargin}" y="${progressBarY}" width="${Math.max(px(10), progressWidth - boxMargin * 2)}" height="${progressBarH}"
    fill="${theme.accent}" opacity="0.90" rx="${progressBarH / 2}"/>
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

    const reactionFile = this.pickReactionFile(category);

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
      await this.generateSubtitleFrame(bgPath, chunk.text, category, progress, framePath, reactionFile, title);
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
    const reactionFile = this.pickReactionFile(category);

    const hookPath = path.join(outputDir, `${uploadId}_hook.png`);
    await this.generateHookFrame(bgPath, title, category, hookPath);
    frames.push({ framePath: hookPath, start: 0, end: 1.5, isHook: true });

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const progress = chunk.end / totalDuration;
      const framePath = path.join(outputDir, `${uploadId}_sub_${String(i).padStart(4, '0')}.png`);
      await this.generateSubtitleFrame(bgPath, chunk.text, category, progress, framePath, reactionFile, title);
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
