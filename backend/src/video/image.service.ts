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

// 스토리 카테고리 다크 테마 (흰 배경 폐기 → 다크 그라디언트)
const STORY_DARK_THEME: Record<string, { bg1: string; bg2: string; accent: string; tag: string }> = {
  'Funny Stories':   { bg1: '#0c0c14', bg2: '#181828', accent: '#f59e0b', tag: '웃긴썰' },
  '이거누구잘못임?': { bg1: '#0e0c14', bg2: '#1c1428', accent: '#a855f7', tag: '판결썰' },
  // 12/22 올인포월드 일러스트 형식 테스트 (실사 영상 + AI 내레이션 형식이 피드 노출 0)
  '해외지식':        { bg1: '#0c1018', bg2: '#14203a', accent: '#3b82f6', tag: '세계정보' },
};

// 텍스트 중심 스타일 카테고리 (Pexels 불필요)
export const STORY_CATEGORIES = ['Funny Stories', '이거누구잘못임?', '해외지식'];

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

// 이모지·기호 제거 (서버에 컬러 이모지 폰트 없음 → SVG 텍스트에서 tofu 박스 방지)
const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}\u{FE00}-\u{FE0F}\u{200D}]/gu;
function stripEmoji(s: string): string {
  return s.replace(EMOJI_RE, '').replace(/\s+/g, ' ').trim();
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

  /**
   * AI 일러스트 배경 위에 커뮤니티 헤더 + 자막을 합성 (레퍼런스 "썰 채널" 스타일).
   * illustrationPath: OpenAI로 생성한 세로 일러스트.
   * isHook=true면 제목을, 아니면 자막 청크를 크게 표시.
   */
  async generateIllustratedFrame(
    illustrationPath: string,
    text: string,
    category: string,
    videoTitle: string,
    progress: number,
    isHook: boolean,
    outputPath: string,
  ): Promise<string> {
    const isJudge = category === '이거누구잘못임?';
    const storyDark = STORY_DARK_THEME[category] ?? { accent: '#f59e0b', tag: '웃긴썰', bg1: '#0c0c14', bg2: '#181828' };
    const accent = storyDark.accent;
    const tagText = storyDark.tag;
    const cleanTitle = stripEmoji(videoTitle.replace(/#\S+/g, ''));
    // 좌우 여백 — YouTube Shorts가 영상을 확대 재생하므로 title-safe ~7% 확보 (edge crop 방지)
    const padX = px(76);

    // ── YouTube Shorts UI 안전영역 ──
    // 상단: 상태바+검색 아이콘 / 하단: 설명·채널·탭바 / 우측: 좋아요·댓글·공유 버튼
    const TOP_SAFE = px(160);    // 헤더를 이만큼 내려 상단 UI 회피
    const BOTTOM_SAFE = px(330); // 자막 블록이 이 위에서 끝나도록 (하단 UI 회피)

    // ── 커뮤니티 카드 헤더 (상단) ──
    const tagH = px(46); const tagW = px(tagText.length >= 4 ? 136 : tagText === '판결썰' ? 118 : 102);
    const tagY = TOP_SAFE;
    // 그리디 워드랩: 글자 수 초과 "전"에 끊어 오버플로 방지
    const greedyWrap = (t: string, max: number): string[] => {
      const words = t.split(/\s+/).filter(Boolean);
      const lines: string[] = [];
      let cur = '';
      for (const w of words) {
        const cand = cur ? `${cur} ${w}` : w;
        if (cur && cand.replace(/\s/g, '').length > max) { lines.push(cur); cur = w; }
        else cur = cand;
      }
      if (cur) lines.push(cur);
      return lines;
    };
    const hTitleLines = greedyWrap(cleanTitle, 9).slice(0, 3);
    const hTitleFs = px(74);
    const hTitleLH = hTitleFs + px(10);
    const hTitleStartY = tagY + tagH + px(18);
    const hTitleBlockH = hTitleLines.length * hTitleLH;
    // 12/09: 가짜 "조회·댓글" 메타 줄 제거 (화면 복잡 + 가짜 수치는 신뢰 하락)
    const headerH = hTitleStartY + hTitleBlockH + px(16);

    const hTitleTexts = hTitleLines.map((line, i) => `
  <text x="${padX}" y="${hTitleStartY + i * hTitleLH + hTitleFs}"
    font-family="'Noto Sans KR','Apple SD Gothic Neo',sans-serif"
    font-size="${hTitleFs}" font-weight="900" fill="white" letter-spacing="-0.5"
    stroke="rgba(0,0,0,0.5)" stroke-width="${px(3)}" paint-order="stroke">${escapeXml(line)}</text>`).join('');

    // ── 자막/제목 본문 (하단 안전영역 위) ──
    // 우측 액션버튼 회피 위해 글자 수 줄여 폭 축소 (중앙 정렬 시 좌우 여유)
    // 12/09 첫 1초 개편: 훅 프레임도 제목 반복이 아니라 지금 읽는 첫 문장(훅)을 크게, 강조색으로
    const bodyText = stripEmoji(text);
    const bodyLines = this.wrapLine(bodyText, 9).slice(0, isHook ? 3 : 2);
    const bodyFs = isHook ? px(88) : px(78);
    const bodyLH = bodyFs + px(16);
    const bodyBlockH = bodyLines.length * bodyLH;
    const bodyBottomY = H - BOTTOM_SAFE;       // 자막 블록이 끝나는 Y (안전영역 경계)
    const bodyTopY = bodyBottomY - bodyBlockH;
    const subScrimTop = bodyTopY - px(50);

    const bodyTexts = bodyLines.map((line, i) => `
  <text x="${W / 2}" y="${bodyTopY + i * bodyLH + Math.round(bodyFs * 0.85)}"
    font-family="'Noto Sans KR','Apple SD Gothic Neo',sans-serif"
    font-size="${bodyFs}" font-weight="900" fill="white" text-anchor="middle"
    stroke="black" stroke-width="${px(9)}" paint-order="stroke"
    letter-spacing="-1"${isHook ? ` fill-opacity="1" style="fill:${i === 0 ? accent : 'white'}"` : ''}>${escapeXml(line)}</text>`).join('');

    // CTA(훅 전용)는 자막 블록 "위"에 배치 — 하단은 YouTube UI가 가림, 진행바는 YouTube 자체 것과 중복이라 제거
    const ctaText = '';  // 12/09: 훅 CTA("끝까지 봐야 됨") 제거 — 첫 문장 자체가 훅
    void isJudge;
    const ctaY = bodyTopY - px(24);
    const scrimTop = isHook ? ctaY - px(44) : subScrimTop;

    const svg = `
<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="topScrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="black" stop-opacity="0.82"/>
      <stop offset="100%" stop-color="black" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="botScrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="black" stop-opacity="0"/>
      <stop offset="30%" stop-color="black" stop-opacity="0.42"/>
      <stop offset="82%" stop-color="black" stop-opacity="0.42"/>
      <stop offset="100%" stop-color="black" stop-opacity="0.1"/>
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="${W}" height="${headerH + px(30)}" fill="url(#topScrim)"/>
  <rect x="0" y="${scrimTop}" width="${W}" height="${bodyBottomY + px(30) - scrimTop}" fill="url(#botScrim)"/>
  <rect x="0" y="0" width="${W}" height="${px(5)}" fill="${accent}"/>
  <rect x="${padX}" y="${tagY}" width="${tagW}" height="${tagH}" rx="${Math.round(tagH / 2)}" fill="${accent}"/>
  <text x="${padX + Math.round(tagW / 2)}" y="${tagY + Math.round(tagH * 0.68)}"
    font-family="'Noto Sans KR',sans-serif" font-size="${px(32)}" font-weight="800" fill="white" text-anchor="middle">${tagText}</text>
  ${hTitleTexts}
  ${bodyTexts}
  ${ctaText ? `<text x="${W / 2}" y="${ctaY}" font-family="'Noto Sans KR',sans-serif" font-size="${px(26)}" font-weight="800" fill="${accent}" text-anchor="middle">${ctaText}</text>` : ''}
</svg>`.trim();

    // 일러스트를 540×960 cover로 리사이즈 후 오버레이 합성
    const bg = await sharp(illustrationPath)
      .resize(W, H, { fit: 'cover', position: 'attention' })
      .toBuffer();

    await sharp(bg)
      .composite([{ input: Buffer.from(svg), blend: 'over' }])
      .png()
      .toFile(outputPath);
    return outputPath;
  }

  async generateBackground(category: string, title: string, outputDir: string, uploadId: string): Promise<string> {
    const theme = THEME[category] ?? { bg1: '#0a0a0a', bg2: '#1a1a1a', accent: '#ffffff', emoji: '✨' };
    const outPath = path.join(outputDir, `${uploadId}_bg.png`);
    const isStory = STORY_CATEGORIES.includes(category);

    const storyDark = STORY_DARK_THEME[category];
    const svg = isStory ? `
<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.2" y2="1">
      <stop offset="0%" stop-color="${storyDark?.bg1 ?? '#0c0c14'}"/>
      <stop offset="50%" stop-color="${storyDark?.bg2 ?? '#181828'}"/>
      <stop offset="100%" stop-color="${storyDark?.bg1 ?? '#0c0c14'}"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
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
    const clean = stripEmoji(hookText.replace(/#\S+/g, ''));
    const isStory = STORY_CATEGORIES.includes(category);

    if (isStory) {
      const isJudge = category === '이거누구잘못임?';
      const storyDark = STORY_DARK_THEME[category] ?? { accent: '#f59e0b', tag: '웃긴썰', bg1: '#0c0c14', bg2: '#181828' };
      const accent = storyDark.accent;
      const tagText = storyDark.tag;

      // 카테고리 pill — 상단 중앙
      const pillW = px(160); const pillH = px(52);
      const pillX = Math.round((W - pillW) / 2);
      const pillY = px(28);

      // Twemoji 이모지 — 중앙 상단
      const emojiSize = px(280);
      const emojiTop = px(110);
      const emojiLeft = Math.round((W - emojiSize) / 2);

      // 제목 텍스트 — 이모지 아래, 흰색 대형
      const titleLines = this.wrapLine(clean, 13).slice(0, 3);
      const titleFs = px(72);
      const titleLH = titleFs + px(16);
      const titleStartY = px(420);

      const titleTexts = titleLines.map((line, i) => `
  <text x="${W / 2}" y="${titleStartY + i * titleLH + Math.round(titleFs * 0.88)}"
    font-family="'Noto Sans KR','Apple SD Gothic Neo',sans-serif"
    font-size="${titleFs}" font-weight="900" fill="white" text-anchor="middle"
    stroke="rgba(0,0,0,0.85)" stroke-width="${px(5)}" paint-order="stroke"
    letter-spacing="-0.5">${escapeXml(line)}</text>`).join('');

      const svg = `
<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <rect x="0" y="0" width="${W}" height="${px(6)}" fill="${accent}"/>
  <rect x="${pillX}" y="${pillY}" width="${pillW}" height="${pillH}" rx="${Math.round(pillH / 2)}" fill="${accent}" opacity="0.18"/>
  <rect x="${pillX}" y="${pillY}" width="${pillW}" height="${pillH}" rx="${Math.round(pillH / 2)}" fill="none" stroke="${accent}" stroke-width="${px(2)}"/>
  <text x="${W / 2}" y="${pillY + Math.round(pillH * 0.68)}"
    font-family="'Noto Sans KR',sans-serif"
    font-size="${px(28)}" font-weight="800" fill="${accent}" text-anchor="middle">${tagText}</text>
  ${titleTexts}
  <rect x="0" y="${H - px(88)}" width="${W}" height="${px(1)}" fill="${accent}" opacity="0.3"/>
  <text x="${W / 2}" y="${H - px(44)}"
    font-family="'Noto Sans KR',sans-serif"
    font-size="${px(30)}" font-weight="800" fill="${accent}" text-anchor="middle">${isJudge ? '판결해줘 댓글로 👇' : '끝까지 봐야 됨 👇'}</text>
</svg>`.trim();

      const composites: OverlayOptions[] = [{ input: Buffer.from(svg), blend: 'over' }];
      const reactionFile = this.pickReactionFile(category);
      if (reactionFile) {
        try {
          const reactionPng = await this.reactionToPng(reactionFile, emojiSize);
          composites.push({ input: reactionPng, left: emojiLeft, top: emojiTop, blend: 'over' });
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
      const storyDark = STORY_DARK_THEME[category] ?? { accent: '#f59e0b', tag: '웃긴썰', bg1: '#0c0c14', bg2: '#181828' };
      const accent = storyDark.accent;
      const tagText = storyDark.tag;

      // 소형 카테고리 pill — 좌상단
      const pillH = px(32);
      const pillW = px(tagText.length >= 4 ? 92 : tagText === '판결썰' ? 82 : 68);
      const pillX = px(16); const pillY = px(16);

      // 초대형 자막 — 수직 중앙 정렬
      const bodyLines = this.wrapLine(stripEmoji(subtitleText), 10).slice(0, 3);
      const bodyFs = px(96);
      const bodyLH = bodyFs + px(24);
      const bodyBlockH = bodyLines.length * bodyLH;
      const textZoneTop = pillY + pillH + px(20);
      const textZoneBottom = H - px(50);
      const bodyTopY = textZoneTop + Math.round((textZoneBottom - textZoneTop - bodyBlockH) / 2);

      // 진행 바
      const progBarY = H - px(24);
      const progBarW = Math.max(px(12), Math.round((W - px(32)) * Math.min(progress, 1)));

      const bodyTexts = bodyLines.map((line, i) => `
  <text x="${W / 2}" y="${bodyTopY + i * bodyLH + Math.round(bodyFs * 0.88)}"
    font-family="'Noto Sans KR','Apple SD Gothic Neo',sans-serif"
    font-size="${bodyFs}" font-weight="900" fill="white" text-anchor="middle"
    stroke="black" stroke-width="${px(10)}" paint-order="stroke"
    letter-spacing="-1">${escapeXml(line)}</text>`).join('');

      const svg = `
<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <rect x="0" y="0" width="${W}" height="${px(4)}" fill="${accent}"/>
  <rect x="${pillX}" y="${pillY}" width="${pillW}" height="${pillH}" rx="${Math.round(pillH / 2)}" fill="${accent}"/>
  <text x="${pillX + Math.round(pillW / 2)}" y="${pillY + Math.round(pillH * 0.72)}"
    font-family="'Noto Sans KR',sans-serif"
    font-size="${px(20)}" font-weight="700" fill="white" text-anchor="middle">${tagText}</text>
  ${bodyTexts}
  <rect x="${px(16)}" y="${progBarY}" width="${W - px(32)}" height="${px(6)}" fill="rgba(255,255,255,0.15)" rx="${px(3)}"/>
  <rect x="${px(16)}" y="${progBarY}" width="${progBarW}" height="${px(6)}" fill="${accent}" rx="${px(3)}"/>
</svg>`.trim();

      await sharp(await sharp(bgPath).toBuffer())
        .composite([{ input: Buffer.from(svg), blend: 'over' }])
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
