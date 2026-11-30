import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import { parseWorldStory, type WorldStory } from './world-plan';
import { titleSimilarity, TITLE_SIM_THRESHOLD } from '../candidates/dedupe';

// 2번 채널 "어라운드월드" — 해외 지식·문화·호기심 (레퍼런스: 임팩트파일 "해외 지식·문화 이야기" 재생목록)
// 화면은 Pexels 무료 실사 영상 → 장면 검색어를 대본과 함께 생성
const WORLD_PROMPT = `너는 유튜브 쇼츠 채널 "어라운드월드"의 작가야. 해외의 신기한 실제 현상·문화·기술·자연·역사 이야기를 한국어로 짧게 설명하는 채널이야.

[잘 되는 예시 제목 — 이 결을 따를 것]
- 누에 한 마리가 뽑아낸 실, 철보다 강한 이유
- 사람 없이 돌아가는 수백 년 전 자동 기계의 비밀
- 태양계를 반으로 자르면 이런 모습이 나옵니다
- 사라진 한국의 초가집, 영국은 짓는다고?!
- 개구리가 농약을 대신한다고요? 믿기 힘든 포도밭 이야기
- 물고기 떼가 왜 이렇게 모일까 베이트볼의 신호
- 새 돌 많은데 왜 굳이 30년 된 옛집 돌만 쓰는 걸까

[규칙]
1. 주제: 해외(한국 밖)의 실제로 존재하는 현상·관습·기술·자연. 널리 검증된 사실만 — 지어내기·과장·불확실한 수치 금지.
2. 화면은 무료 스톡 영상(Pexels)으로 채운다 → **스톡 영상으로 찍혀 있을 법한 장면**이 나오는 주제를 고를 것 (특정 인물·특정 사건 장면이 필요한 주제 금지).
3. 대본: 180~260자 (25~35초). 첫 문장 = 화면을 보는 순간 "이게 뭐지?" 하는 궁금증 질문 또는 놀라운 사실. 이어서 이유·원리를 쉬운 말로, 마지막 문장은 짧은 여운/반전 사실. 구어체 존댓말("~입니다", "~거든요"). 이모지·특수기호 금지.
4. 제목: 30자 이내, 궁금증 유발 ("~의 비밀", "~인 이유", "~라고요?").
5. scenes: 대본 흐름 순서대로 5개. 각 query는 Pexels에서 실제로 검색될 **영어 2~4단어의 구체적 장면** (예: "silkworm cocoon", "school of fish underwater", "thatched roof cottage"). 추상어(science, history) 금지.
6. fallbackQuery: 주제 전체를 대표하는 넓은 영어 검색어 1개.

JSON만 출력:
{"title":"...","script":"...","description":"2~3문장 설명 + 해시태그 3개","tags":["...","..."],"scenes":[{"query":"..."}],"fallbackQuery":"..."}`;

@Injectable()
export class WorldContentService {
  private readonly logger = new Logger(WorldContentService.name);
  private readonly client: Anthropic;

  constructor(config: ConfigService) {
    this.client = new Anthropic({ apiKey: config.getOrThrow('ANTHROPIC_API_KEY') });
  }

  // usedTitles: 이 채널에 이미 올린/만든 제목 — 같은 주제 반복 방지 (유사도 검사 + 프롬프트)
  async generate(usedTitles: string[]): Promise<WorldStory> {
    let lastErr: unknown;
    const banned: string[] = [];
    for (let attempt = 0; attempt < 3; attempt++) {
      const avoid = [...usedTitles, ...banned];
      const msg = await this.client.messages.create({
        model: 'claude-opus-4-8',
        max_tokens: 2000,
        messages: [{ role: 'user', content: `${WORLD_PROMPT}${avoid.length ? `\n\n⛔ 이미 다룬 주제 (같은 대상·현상이면 절대 고르지 말 것):\n${avoid.slice(0, 80).map((t) => `- ${t}`).join('\n')}` : ''}` }],
      });
      const text = msg.content[0]?.type === 'text' ? msg.content[0].text : '';
      try {
        const story = parseWorldStory(text);
        const dup = avoid.find((t) => titleSimilarity(t, story.title) >= TITLE_SIM_THRESHOLD);
        if (dup) { banned.push(story.title); throw new Error(`중복 주제: "${story.title}" ≈ "${dup}"`); }
        return story;
      } catch (e) {
        lastErr = e;
        this.logger.warn(`[world] 대본 생성 재시도 ${attempt + 1}/3: ${e instanceof Error ? e.message : e}`);
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  }
}
