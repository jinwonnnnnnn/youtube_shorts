import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import { parseEnrich, mergeBoxes, parseCaptionBoxes, type Box, COMMONS_FALLBACK_KEYWORDS, COMMONS_TOPICS, extractJson, parseTopicKeywords, parseWorldPick, pickTopics, WORLD_TOPICS, type WorldStory } from './world-plan';
import { commonsSearchUrl, parseCommonsSearch, type CommonsClip } from './commons';
import { titleSimilarity, TITLE_SIM_THRESHOLD } from '../candidates/dedupe';
import { cleanComment, fallbackComment } from '../content/engagement';

// 2번 채널 "올인포월드" — 레퍼런스(임팩트파일 "해외 지식·문화 이야기"): 신기한 실제 장면 1개 + 왜 그런지 설명
// 12/01 사용자 피드백 "전혀 상관없는 영상" → 주제 먼저(Pexels 검색) 방식 폐기, **영상을 먼저 고르고 그 영상을 설명하는 대본**
const UA = 'AroundWorldShortsBot/1.0 (+https://youtube-shorts-jw.fly.dev)';
const MODEL = 'claude-opus-4-8';

const KEYWORD_PROMPT = (topics: { name: string; hint: string }[], avoid: string[]) => `유튜브 쇼츠 채널 "올인포월드"(해외의 흥미로운 실제 영상 + 한국어 설명) 소재를 찾을 영어 검색어를 만들어줘.

이번 주제 (각 주제마다 검색어 4개):
${topics.map((t) => `- ${t.name}: ${t.hint}`).join('\n')}

- 보는 순간 "어떻게 만들지?", "왜 저럴까?", "저 나라는 저렇게 해?" 하고 궁금해지는 **해외의 실제 장면**이 나올 만한 것
- 1~4단어 영어, 실제로 촬영된 영상이 많을 법한 구체적인 대상·과정·현상·장소 (추상어·사람 이름만 단독 금지)
${avoid.length ? `- 이미 다룬 주제와 겹치지 말 것: ${avoid.slice(0, 60).join(' / ')}` : ''}

JSON만 출력 (키 = 주제명): {"주제명": ["...", "..."]}`;

const PICK_PROMPT = (n: number, avoid: string[]) => `위 ${n}개는 Wikimedia Commons의 실제 영상 후보야 (각 이미지 = 그 영상의 한 장면, 번호·제목·설명·길이 포함).
유튜브 쇼츠 채널 "올인포월드"(해외의 흥미로운 실제 영상을 한국어로 짧게 설명) 영상 1개를 만들 후보를 골라줘.

[고르는 기준]
- 화면을 보는 순간 궁금해지는 구체적인 장면 — 만드는 과정·기계·자연·문화·음식·건축 등 (움직임이 있는 실제 촬영)
- 탈락: 사람이 말만 하는 장면, 슬라이드·도표·현미경 실험, 화질이 나쁘거나 무엇인지 알 수 없는 장면
- 전부 별로면 pick -1
${avoid.length ? `- 이미 다룬 주제와 같은 대상이면 탈락: ${avoid.slice(0, 60).join(' / ')}` : ''}

[대본 규칙]
- **고른 영상에 실제로 보이는 것**을 설명할 것 (영상에 없는 장면 묘사 금지). 영상 제목·설명의 사실 + 널리 검증된 상식만, 지어내기·불확실한 수치 금지
- 180~260자 (25~35초). 첫 문장 = 화면을 가리키는 궁금증 질문 또는 놀라운 사실 ("지금 보시는 이건 ~입니다" 류). 이어서 원리·이유를 쉬운 말로, 마지막은 짧은 여운
- 구어체 존댓말("~입니다", "~거든요"), 이모지·특수기호 금지
- 제목: 30자 이내. 터진 패턴을 따를 것 — "~의 정체는?", "왜 굳이 ~할까", "~처럼 보이지만 사실은 ~", "~가 금지됐던 이유", "~? 이거 하나면 끝", 한국과 비교("한국엔 사라졌는데 ~는")

JSON만 출력: {"pick": 번호, "title": "...", "script": "...", "description": "2~3문장 + 해시태그 3개", "tags": ["..."]}`;

@Injectable()
export class WorldContentService {
  private readonly logger = new Logger(WorldContentService.name);
  private readonly client: Anthropic;

  constructor(config: ConfigService) {
    this.client = new Anthropic({ apiKey: config.getOrThrow('ANTHROPIC_API_KEY') });
  }

  // usedTitles: 이 채널에서 이미 다룬 제목 / usedClipUrls: 이미 쓴 영상 (같은 영상 재사용 방지)
  async generate(usedTitles: string[], usedClipUrls: Set<string> = new Set()): Promise<WorldStory> {
    let lastErr: unknown;
    const banned: string[] = [];
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const avoid = [...usedTitles, ...banned];
        // 커먼즈용 넓은 주제 + 검증된 검색어를 섞어 후보 확보 (12/11 후보 1개로 2일 연속 실패)
        const kws = (await this.topicKeywords(avoid, COMMONS_TOPICS)).map((k) => k.q);
        const extra = [...COMMONS_FALLBACK_KEYWORDS].sort(() => Math.random() - 0.5).slice(0, 6);
        const keywords = [...new Set([...kws, ...extra])];
        const candidates = await this.collect(keywords, usedClipUrls, 10);
        if (candidates.length < 2) throw new Error(`커먼즈 후보 부족 (${candidates.length}개)`);
        const story = await this.pick(candidates, avoid);
        const dup = avoid.find((t) => titleSimilarity(t, story.title) >= TITLE_SIM_THRESHOLD);
        if (dup) { banned.push(story.title); throw new Error(`중복 주제: "${story.title}" ≈ "${dup}"`); }
        this.logger.log(`[world] 선택: "${story.clip.title}" (${story.clip.duration}s, ${story.clip.license}) → "${story.title}"`);
        return story;
      } catch (e) {
        lastErr = e;
        this.logger.warn(`[world] 소재 선택 재시도 ${attempt + 1}/2: ${e instanceof Error ? e.message : e}`);
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  }

  // 주제 3개를 무작위로 골라 주제별 검색어 → 주제를 번갈아 섞은 목록 (12/01: 요일 고정 대신 무작위)
  async topicKeywords(avoid: string[], from = WORLD_TOPICS): Promise<{ topic: string; q: string }[]> {
    const topics = pickTopics(3, Math.random, from);
    const msg = await this.client.messages.create({ model: MODEL, max_tokens: 800, messages: [{ role: 'user', content: KEYWORD_PROMPT(topics, avoid) }] });
    const kws = parseTopicKeywords(msg.content[0]?.type === 'text' ? msg.content[0].text : '', 12);
    this.logger.log(`[world] 주제: ${topics.map((t) => t.name).join(', ')} → 검색어 ${kws.length}개`);
    return kws;
  }

  async keywords(avoid: string[]): Promise<string[]> {
    return (await this.topicKeywords(avoid)).map((k) => k.q);
  }

  // 검색어별로 커먼즈 검색 → 재사용 가능한 클립을 검색어당 최대 2개, 총 max개까지
  private async collect(keywords: string[], usedUrls: Set<string>, max: number): Promise<CommonsClip[]> {
    const out: CommonsClip[] = [];
    for (const kw of keywords) {
      if (out.length >= max) break;
      try {
        const clips = parseCommonsSearch(await this.getJson(commonsSearchUrl(kw)))
          .filter((c) => !usedUrls.has(c.url) && c.thumbUrl && !out.some((o) => o.url === c.url));
        out.push(...clips.slice(0, 2));
      } catch (e) {
        this.logger.warn(`[world] 커먼즈 검색 실패 "${kw}": ${e instanceof Error ? e.message : e}`);
      }
      await new Promise((r) => setTimeout(r, 800)); // 커먼즈 API 예의 (429 방지)
    }
    return out.slice(0, max);
  }

  // 후보 포스터 이미지 + 메타데이터를 Claude에 보여주고 하나 선택 + 대본
  private async pick(candidates: CommonsClip[], avoid: string[]): Promise<WorldStory> {
    const content: Anthropic.MessageParam['content'] = [];
    const shown: CommonsClip[] = [];
    for (const c of candidates) {
      const img = await this.getImage(c.thumbUrl).catch(() => null);
      if (!img) continue;
      content.push({ type: 'text', text: `[${shown.length}] ${c.title} — ${c.duration}초 — ${c.description || '(설명 없음)'}` });
      content.push({ type: 'image', source: { type: 'base64', media_type: img.mime, data: img.b64 } });
      shown.push(c);
    }
    if (shown.length < 2) throw new Error('후보 이미지 로드 실패');
    content.push({ type: 'text', text: PICK_PROMPT(shown.length, avoid) });
    const msg = await this.client.messages.create({ model: MODEL, max_tokens: 1500, messages: [{ role: 'user', content }] });
    return parseWorldPick(msg.content[0]?.type === 'text' ? msg.content[0].text : '', shown);
  }

  // 해외 유튜브 후보 고르기 — 썸네일·제목을 보고 "쇼츠로 재밌을" 것만, 서로 다른 소재로 최대 n개 (12/03: 재미없음·중복 피드백)
  async rankCandidates(pool: { title: string; channelTitle: string; views: number; thumb: { b64: string; mime: 'image/jpeg' | 'image/png' } | null }[], n: number, haveAlready: string[] = []): Promise<number[]> {
    const content: Anthropic.MessageParam['content'] = [];
    pool.forEach((p, i) => {
      content.push({ type: 'text', text: `[${i}] ${p.title} — ${p.channelTitle}, 조회수 ${p.views.toLocaleString()}` });
      if (p.thumb) content.push({ type: 'image', source: { type: 'base64', media_type: p.thumb.mime, data: p.thumb.b64 } });
    });
    content.push({ type: 'text', text: `위 ${pool.length}개는 해외 유튜브 쇼츠야. 한국어 더빙·설명을 입혀 쇼츠 채널 "올인포월드"에 올릴 후보를 최대 ${n}개 골라줘.

[기준]
- 한국 시청자가 첫 2초에 멈춰서 끝까지 볼 만큼 **궁금증이 생기는** 것 우선. 레퍼런스 채널에서 실제로 터진 패턴:
  · 정체 미스터리 "바다에서 건져 올린 이것의 정체는?"(500만) · 동물의 이유 있는 행동 "물고기 떼가 왜 이렇게 모일까"(608만)
  · 보는 맛 있는 손작업 "풀만 엮어서 만든 자연 매트"(308만) · "왜 굳이" 관습 "새 돌 많은데 왜 굳이 옛집 돌만 쓸까"(268만)
  · 금지·반전 "일본 전통 걸음이 금지됐던 이유"(241만) · 생활 꿀템 "누수? 이 작은 패치 하나면"(240만) · "벽돌처럼 보이지만 사실은 시멘트"(140만) · 한국과 비교 "사라진 한국의 초가집, 영국은 짓는다고?!"(135만)
  · 약했던 것: 원리 설명형 과학·기계(1~2만), 단순 스펙터클(화산·상어 사냥)은 흔해서 덜 멈춤
- 원본 조회수가 높아도 한국 시청자가 궁금해하지 않을 것(서양 밈·말장난·인물 리액션 위주)은 탈락
- **서로 다른 소재**만 (같은 축제·같은 동물·같은 음식 등 비슷한 건 1개만)
- 탈락: 뉴스·인터뷰·말로만 하는 영상, 화면만 봐서는 뭔지 모르는 것, 자극적·위험·혐오 장면, 단순 브이로그
- 탈락: **남의 영상을 모아 올리는 채널** (채널명이 WTF·Daily·Viral·Clips·Best of·Compilation·Moments·Unexpected 류이거나 여러 출처 짜깁기로 보이는 것) — 원작자가 아니라 허락받아도 효력 없음
${haveAlready.length ? `- 이미 있는 소재와 같으면 탈락 (같은 음식·같은 동물·같은 축제 등): ${haveAlready.slice(0, 40).join(' / ')}` : ''}
- 쓸 만한 게 적으면 적게 골라도 됨

JSON만 출력: {"picks": [번호, ...]}  (재밌는 순)` });
    const msg = await this.client.messages.create({ model: MODEL, max_tokens: 300, messages: [{ role: 'user', content }] });
    const text = msg.content[0]?.type === 'text' ? msg.content[0].text : '';
    let picks: unknown[] = [];
    try { picks = JSON.parse(extractJson(text, '{')).picks ?? []; } catch { /* 선택 실패 → 빈 목록 */ }
    return [...new Set(picks.map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < pool.length))].slice(0, n);
  }

  // 해외 유튜브 후보 초안 — 영상은 받지 않고 공개 정보(썸네일·원제목·설명)만으로 한국어 제목·대본 초안
  async draftFromMeta(thumb: { b64: string; mime: 'image/jpeg' | 'image/png' } | null, meta: { title: string; description: string }, avoid: string[]) {
    const content: Anthropic.MessageParam['content'] = [];
    if (thumb) content.push({ type: 'image', source: { type: 'base64', media_type: thumb.mime, data: thumb.b64 } });
    content.push({ type: 'text', text: `위 이미지는 해외 유튜브 쇼츠의 썸네일이야.\n원제목: ${meta.title}\n원본 설명: ${meta.description || '(없음)'}

이 영상에 한국어 더빙을 입혀 올인포월드 채널에 올릴 거야. 썸네일·원제목·설명으로 알 수 있는 내용만 바탕으로 써줘 (영상에서 확인되지 않는 세부 묘사는 피하고 일반적인 원리·배경 위주로).
${PICK_PROMPT(0, avoid).split('[대본 규칙]')[1].replace(/JSON만 출력:.*$/s, '')}
JSON만 출력: {"pick": 0, "title": "...", "script": "...", "description": "2~3문장 + 해시태그 3개", "tags": ["..."]}` });
    const msg = await this.client.messages.create({ model: MODEL, max_tokens: 1500, messages: [{ role: 'user', content }] });
    const dummy = { title: '', pageUrl: '', url: '', thumbUrl: '', description: '', artist: '', license: '', duration: 0, width: 0, height: 0 };
    const { title, script, description, tags } = parseWorldPick(msg.content[0]?.type === 'text' ? msg.content[0].text : '', [dummy]);
    return { title, script, description, tags };
  }

  // 원본에 새겨진 자막(말·설명 문장) 위치 찾기 — 워터마크·아이디·장면 속 간판은 제외
  async findCaptionBoxes(frames: Buffer[]): Promise<Box[]> {
    if (!frames.length) return [];
    try {
      const content: Anthropic.MessageParam['content'] = frames.map((f) => ({
        type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: f.toString('base64') },
      }));
      content.push({ type: 'text', text: `위 이미지들은 한 영상의 장면들이야. 영상 위에 편집으로 새겨 넣은 **자막·설명 문장 텍스트**가 있는 영역을 찾아줘.
- 포함: 말 자막, 설명 문구, 큰 제목 텍스트 (영상 편집으로 덧붙인 글자)
- 제외: 워터마크, 로고, @아이디·채널명, 촬영된 장면 속 간판·포장지 글자
- 좌표는 이미지 크기 대비 0~1 비율 (x,y = 왼쪽 위). 장면마다 위치가 다르면 각각
- 그런 텍스트가 없으면 빈 배열
JSON만 출력: {"boxes":[{"x":0.1,"y":0.7,"w":0.8,"h":0.1}]}` });
      const msg = await this.client.messages.create({ model: MODEL, max_tokens: 400, messages: [{ role: 'user', content }] });
      return mergeBoxes(parseCaptionBoxes(msg.content[0]?.type === 'text' ? msg.content[0].text : ''));
    } catch (e) {
      this.logger.warn(`[world] 원본 자막 위치 찾기 실패: ${e instanceof Error ? e.message : e}`);
      return [];
    }
  }

  // 재가공용 정보: 어느 나라·장소 이야기인지 + 화면에 띄울 짧은 팩트 2개 (원본에 없는 정보 추가)
  async enrich(title: string, script: string): Promise<{ place: string; facts: string[] }> {
    try {
      const msg = await this.client.messages.create({
        model: 'claude-haiku-4-5-20251001', max_tokens: 300,
        messages: [{ role: 'user', content: `쇼츠 "${title}" 대본: ${script.slice(0, 600)}
1) place: 이 이야기의 나라·지역 이름 (한국어, 2~8자, 예: "스코틀랜드", "일본 교토"). 모르면 빈 문자열
2) facts: 화면 카드로 띄울 핵심 정보 2개 — 각 20자 이내, 숫자·비교 위주 (예: "높이 35m, 배 2척을 한 번에"). 대본·널리 알려진 사실만, 지어내기 금지
JSON만: {"place":"...","facts":["...","..."]}` }],
      });
      return parseEnrich(msg.content[0]?.type === 'text' ? msg.content[0].text : '');
    } catch {
      return { place: '', facts: [] };
    }
  }

  // 업로드 직후 참여 유도 댓글
  async engagementComment(title: string, script: string): Promise<string> {
    try {
      const msg = await this.client.messages.create({
        model: 'claude-haiku-4-5-20251001', max_tokens: 150,
        messages: [{ role: 'user', content: `유튜브 쇼츠 "${title}"(해외의 신기한 실제 영상 설명)의 채널 주인으로서 첫 댓글 하나.
대본: ${script.slice(0, 500)}
- 시청자가 답하고 싶어지는 짧은 질문 1개 (예: "이거 실제로 본 적 있는 분 계세요?", "한국에도 있으면 좋겠다 vs 별로다?")
- 40~80자, 존댓말, 이모지 최대 1개, 해시태그·링크 금지
댓글 문장만 출력:` }],
      });
      return cleanComment(msg.content[0]?.type === 'text' ? msg.content[0].text : '') ?? fallbackComment('world');
    } catch {
      return fallbackComment('world');
    }
  }

  async fetchImage(url: string) {
    return this.getImage(url);
  }

  // 사용자가 원작자 허락을 받고 등록한 영상 — 장면 프레임을 보고 그 영상을 설명하는 대본 작성
  async scriptForFrames(frames: Buffer[], hint: { note?: string; sourceTitle?: string }, avoid: string[]): Promise<{ title: string; script: string; description: string; tags: string[] }> {
    const content: Anthropic.MessageParam['content'] = frames.map((f) => ({
      type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: f.toString('base64') },
    }));
    content.push({ type: 'text', text: `위 이미지들은 한 영상의 장면을 시간 순서대로 뽑은 거야.${hint.sourceTitle ? `\n원본 제목: ${hint.sourceTitle}` : ''}${hint.note ? `\n등록자 메모(영상 내용 힌트): ${hint.note}` : ''}

${PICK_PROMPT(0, avoid).split('[대본 규칙]')[1].replace(/JSON만 출력:.*$/s, '')}
JSON만 출력: {"pick": 0, "title": "...", "script": "...", "description": "2~3문장 + 해시태그 3개", "tags": ["..."]}` });
    const msg = await this.client.messages.create({ model: MODEL, max_tokens: 1500, messages: [{ role: 'user', content }] });
    const dummy = { title: '', pageUrl: '', url: '', thumbUrl: '', description: '', artist: '', license: '', duration: 0, width: 0, height: 0 };
    const { title, script, description, tags } = parseWorldPick(msg.content[0]?.type === 'text' ? msg.content[0].text : '', [dummy]);
    return { title, script, description, tags };
  }

  private async getJson(url: string): Promise<unknown> {
    for (let i = 0; i < 2; i++) {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (res.status === 429) { await new Promise((r) => setTimeout(r, 5000)); continue; }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    }
    throw new Error('HTTP 429 (커먼즈 요청 제한)');
  }

  private async getImage(url: string): Promise<{ b64: string; mime: 'image/jpeg' | 'image/png' }> {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const mime = (res.headers.get('content-type') ?? '').includes('png') ? 'image/png' : 'image/jpeg';
    return { b64: Buffer.from(await res.arrayBuffer()).toString('base64'), mime };
  }
}
