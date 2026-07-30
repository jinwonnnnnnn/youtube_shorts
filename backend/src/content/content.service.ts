import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';

export interface CategoryConfig {
  name: string;
  keywords: string;
  targetAge: string;
  uploadHour: number;
  uploadMinute: number;
  cronExpression: string;
  subTopics: string[];
}

export const CATEGORIES: CategoryConfig[] = [
  {
    name: 'AI & Technology',
    keywords: 'ChatGPT 활용법, AI 생산성 도구, 무료 AI 꿀팁, 즉시 써먹는 AI',
    targetAge: '20-40대 직장인/대학생',
    uploadHour: 19,
    uploadMinute: 0,
    cronExpression: '0 10 * * *',
    subTopics: [
      'ChatGPT로 업무 시간 하루 2시간 줄이기',
      'Cursor AI로 코드 10분 만에 짜는 법',
      'Perplexity로 구글 검색 3배 빠르게',
      'Claude AI로 PPT 초안 5분 완성',
      '무료 AI 이미지 생성 TOP 3 비교',
      'Notion AI로 회의록 자동 정리',
      'ChatGPT 프롬프트 이것만 알면 됨',
      'AI 번역 DeepL vs 파파고 실제 차이',
      'Gemini로 유튜브 영상 요약하는 법',
      'AI로 영어 이메일 30초 만에 작성',
      '챗GPT로 이력서 합격률 올리는 법',
      '무료 AI 음성 생성 도구 활용법',
      'AI로 엑셀 수식 자동 완성하기',
      '클로바 노트로 강의 녹음 자동 정리',
      'AI 검색 엔진 3종 실전 비교',
    ],
  },
  {
    name: 'Finance Tips',
    keywords: '재테크 입문, 절약 노하우, 주식 기초, 경제 상식, 세금 절약',
    targetAge: '30-40대 직장인',
    uploadHour: 12,
    uploadMinute: 0,
    cronExpression: '0 3 * * *',
    subTopics: [
      '월급 300만원으로 연 1000만원 모으는 공식',
      '신용카드 혜택 연 30만원 더 받는 법',
      'ISA 계좌로 세금 연 200만원 아끼기',
      '청약통장 한 달에 10만원이면 되는 이유',
      '연말정산 환급 50만원 더 받는 꿀팁',
      '파킹통장 금리 비교 어디가 제일 높나',
      '체크카드 vs 신용카드 진짜 손익 계산',
      '적금 vs ETF 5년 후 결과 시뮬레이션',
      '주식 처음 시작하면 이것만 사라',
      '월세 vs 전세 실제 손익 계산법',
      '비상금 최소 얼마 있어야 안전한가',
      '자동이체로 강제 저축 월 50만원 만들기',
      '중고거래 사기 안 당하는 3가지 법칙',
      '구독 서비스 끊으면 연 100만원 아낀다',
      '사회초년생 첫 월급 쪼개는 황금 공식',
    ],
  },
  {
    name: 'Life Hacks',
    keywords: '의외로 모르는 생활꿀팁, 즉시 써먹는 팁, 청소 꿀팁, 돈 절약 생활법',
    targetAge: '20-30대 전반',
    uploadHour: 21,
    uploadMinute: 0,
    cronExpression: '0 12 * * *',
    subTopics: [
      '의외로 모르는 냉장고 정리 공식',
      '화장실 물때 5분 만에 싹 제거하는 법',
      '세탁기 냄새 제거 비법 (세제 넣지 마세요)',
      '식비 주 5만원으로 줄이는 장보기 순서',
      '쿠팡 최저가 사는 정확한 타이밍',
      '이삿짐 혼자 싸는 순서 알면 3시간 단축',
      '유통기한 지난 음식 먹어도 되는 기준',
      '집중력 3배 오르는 공부 환경 세팅법',
      '전기세 아끼는 멀티탭 사용 꿀팁',
      '옷 구김 다리미 없이 5분에 없애기',
      '냄비 태웠을 때 5분 복구법',
      '스마트폰 배터리 2배 오래 쓰는 법',
      '아마존 직구 vs 쿠팡 어디가 더 싸나',
      '구독 서비스 정리하면 얼마 아끼나',
      '택배 박스 5초 만에 접는 법',
    ],
  },
  {
    name: 'Quick Facts',
    keywords: '놀라운 사실, 심리학 꿀팁, 과학 상식, 역사 비하인드, 뇌과학',
    targetAge: '15-30대',
    uploadHour: 22,
    uploadMinute: 0,
    cronExpression: '0 13 * * *',
    subTopics: [
      '실수로 발명됐는데 지금 없으면 못 사는 것들',
      '인간 뇌가 하루에 저지르는 착각 3가지',
      '색깔이 사람 심리에 미치는 충격적인 영향',
      '역사 속 말도 안 되는 우연의 일치',
      '심리학이 증명한 첫인상 결정되는 시간',
      '동물 세계의 충격적인 생존 전략',
      '언어가 달라지면 생각도 달라지는 이유',
      '과학이 증명한 행복해지는 가장 빠른 방법',
      '천재들의 공통된 수면 습관 (놀람 주의)',
      '인류 역사 바꾼 발명품의 황당한 탄생',
      '기억이 사실과 다른 뇌과학적 이유',
      '착시 현상이 생기는 뇌 원리',
      '실제로 존재했던 말도 안 되는 법률',
      '우주에서 가장 이상한 행성',
      '유통기한의 진실 (식품 회사가 숨기는 것)',
    ],
  },
  {
    name: 'Funny Stories',
    keywords: '웃긴썰, 직장썰, 황당한 일상, 공감썰, 실화 에피소드',
    targetAge: '20-30대 전반',
    uploadHour: 20,
    uploadMinute: 0,
    cronExpression: '0 11 * * *',
    subTopics: [
      '직장 상사한테 있었던 황당한 일',
      '택시기사 아저씨한테 들은 썰',
      '편의점 알바하다 생긴 진짜 웃긴 일',
      '소개팅에서 실제로 있었던 황당 썰',
      '군대에서 겪은 말도 안 되는 상황',
      '학교 선생님이 저질렀던 웃긴 실수',
      '대학교 MT에서 생긴 레전드 사건',
      '배달 기사님한테 받은 황당한 연락',
      '헬스장에서 목격한 진짜 웃긴 장면',
      '온라인 중고거래 하다 벌어진 일',
      '병원에서 겪은 황당하고 웃긴 일',
      '카페에서 옆 테이블 대화 들은 썰',
      '아파트 층간소음 전쟁 실화',
      '해외여행에서 겪은 황당한 실수',
      '면접장에서 실제로 있었던 웃긴 상황',
      '마트 계산대에서 벌어진 황당한 일',
      '지하철에서 목격한 진짜 웃긴 장면',
      '카카오택시 기사님과 생긴 레전드 대화',
      '치킨집 알바하다가 받은 황당한 주문',
      '부모님과 스마트폰 때문에 생긴 웃긴 일',
    ],
  },
];

// 일반 카테고리 순환용 (Funny Stories 제외)
export const ROTATING_CATEGORIES = CATEGORIES.filter((c) => c.name !== 'Funny Stories');

export interface GeneratedContent {
  title: string;
  description: string;
  script: string;
  category: string;
  tags: string[];
  pexelsQuery: string;
}

@Injectable()
export class ContentService {
  private readonly logger = new Logger(ContentService.name);
  private readonly client: Anthropic;

  constructor(private readonly config: ConfigService) {
    this.client = new Anthropic({
      apiKey: config.getOrThrow('ANTHROPIC_API_KEY'),
      timeout: 60_000, // 60초 타임아웃
    });
  }

  getTodayCategory(): CategoryConfig {
    const daysSinceEpoch = Math.floor(Date.now() / 86_400_000);
    return ROTATING_CATEGORIES[daysSinceEpoch % ROTATING_CATEGORIES.length];
  }

  // 최근 사용 안 한 주제 중 랜덤 선택 (같은 날 반복 트리거 대응)
  private pickSubTopic(category: CategoryConfig, recentTitles: string[]): string {
    const topics = category.subTopics;

    const isOverlap = (topic: string) =>
      recentTitles.some((t) =>
        topic.split(/\s+/).some((word) => word.length > 2 && t.includes(word)),
      );

    const fresh = topics.filter((t) => !isOverlap(t));
    const pool = fresh.length > 0 ? fresh : topics;

    return pool[Math.floor(Math.random() * pool.length)];
  }

  async generateContent(
    categoryOverride?: string,
    recentTitles: string[] = [],
    googleTrends: string[] = [],
    analyticsHints = '',
  ): Promise<GeneratedContent> {
    const categoryNames = CATEGORIES.map((c) => c.name).join(', ');
    const avoidList = recentTitles.length > 0
      ? `\n⚠️ 최근 업로드와 겹치지 말 것:\n${recentTitles.slice(0, 8).map((t) => `- ${t}`).join('\n')}`
      : '';
    const analyticsBlock = analyticsHints
      ? `\n\n📊 채널 성과 분석 기반 지침 (반드시 반영):\n${analyticsHints}`
      : '';

    // 트렌딩이 있으면 Claude가 카테고리+주제 직접 결정, 없으면 기존 방식 폴백
    const useTrending = googleTrends.length > 0 && !categoryOverride;

    let prompt: string;
    if (useTrending) {
      this.logger.log(`트렌딩 기반 콘텐츠 생성 (${googleTrends.length}개 트렌드)`);
      prompt = `당신은 조회수 높은 유튜브 쇼츠 콘텐츠 전문 크리에이터입니다.

🔥 오늘 한국 Google 트렌딩 검색어 TOP:
${googleTrends.slice(0, 20).map((t, i) => `${i + 1}. ${t}`).join('\n')}

사용 가능한 카테고리: ${categoryNames}
${avoidList}${analyticsBlock}

위 트렌딩을 분석해서:
1. 가장 클릭률 높을 트렌딩 토픽을 골라
2. 어울리는 카테고리를 선택해
3. 해당 주제로 쇼츠 콘텐츠를 만들어

JSON만 응답 (다른 텍스트 없이):
{
  "category": "카테고리명 (${categoryNames} 중 하나)",
  "title": "클릭 유도 제목 (최대 70자, 숫자/감탄사, #Shorts 포함)",
  "description": "영상 설명 (300~500자, 해시태그 7개 이상, #Shorts #쇼츠 필수)",
  "script": "45~55초 나레이션 (구어체, 아래 조건 필수)",
  "tags": ["태그1", "태그2", "태그3", "태그4", "태그5", "Shorts", "쇼츠"],
  "pexelsQuery": "3-5 English keywords for Pexels (matching the topic)"
}

스크립트 필수:
- 첫 문장: 충격/질문/반전으로 즉시 시선 잡기
- 구체적 숫자/데이터 2개 이상
- 마지막: "좋아요와 구독 부탁드려요!"
- 문장 짧고 끊어서 (15자 이내)
- 절대 금지: 번호(1. 2. 3.) 또는 (첫째, 둘째, 셋째) 같은 번호 매기기 사용 금지. 자연스러운 구어체 문장으로만.`;
    } else {
      const category = categoryOverride
        ? (CATEGORIES.find((c) => c.name === categoryOverride) ?? this.getTodayCategory())
        : this.getTodayCategory();
      const subTopic = this.pickSubTopic(category, recentTitles);
      this.logger.log(`폴백 콘텐츠 생성: [${category.name}] ${subTopic}`);

      if (category.name === 'Funny Stories') {
        prompt = `당신은 유튜브 쇼츠에서 조회수 터지는 "웃긴썰 읽어주는 남자" 채널 운영자입니다.
주제 힌트: ${subTopic}
${avoidList}

핵심 원칙 — 이걸 못 지키면 실패입니다:
1. 제목 공식: "[장소/상황]에서 [사람]이 [충격 행동] 실화임? 결말 [감정 반응]" — "실화임", "결말 충격", "할말하않", "이게 말이 돼?" 필수
2. 스크립트는 친구한테 카톡으로 웃긴 일 전해주는 말투. 격식 없이, 생동감 있게
3. 구체적인 디테일이 웃음 포인트 (금액, 시간, 대사, 표정 등 상상되게 묘사)
4. 반전이나 황당한 결말이 반드시 있어야 함 — 예상 가능한 결말은 재미없음
5. 실제로 일어날 법한 상황 (너무 황당하면 공감 안 됨, 너무 평범하면 재미없음)

실제 조회수 2000+ 찍은 성공 예시 제목:
- "헬스장에서 목격한 거 실화임? 결말 보고 빵 터졌습니다 😂"
- "택시기사 아저씨가 손님한테 들은 얘기 실화임?? 결말에 진짜 할말하않 😶"
- "배달 기사님한테 온 문자 보고 진짜 눈 의심했습니다 😨 결말 충격 실화"

좋은 스크립트 스타일:
"야 이거 진짜 오늘 있었던 일인데. 우리 팀장이 회식 장소 자기가 고른다고 했잖아요. 근데 갑자기 저한테 전화가 왔어요. 나 지금 배탈 났다고. 그러면서 하는 말이... 너희끼리 가서 먹어. 근데 영수증은 내 이름으로 끊어놔. 아니 이게 무슨 소리야. 본인이 고른 식당을 본인이 안 가면서 결제는 본인 이름으로?? 결국 팀장 없이 팀장 카드로 소고기 먹었습니다. 공감되면 좋아요 눌러요~"

JSON만 응답 (다른 텍스트 절대 없이):
{
  "category": "Funny Stories",
  "title": "위 성공 예시와 같은 패턴으로 (최대 60자, '실화임' 또는 '결말' 포함, #Shorts 포함)",
  "description": "영상 설명 (300~500자, 해시태그 7개+, #Shorts #쇼츠 #웃긴썰 #공감썰 #실화 필수)",
  "script": "45~55초 나레이션. 구어체 친구한테 말하듯. 짧은 문장. 대화 직접 인용. 반전 결말 필수. 마무리 '공감되면 좋아요 눌러요~'",
  "tags": ["웃긴썰","공감썰","실화","황당","직장썰","Shorts","쇼츠"],
  "pexelsQuery": "3-5 English Pexels keywords matching the scene (e.g. office coworkers laughing, restaurant bill, street surprise)"
}`;
      } else {
        // 카테고리별 맞춤 제목 공식
        const titleFormula: Record<string, string> = {
          'Finance Tips': '구체적 금액/기간 + "모르면 손해" 또는 "이렇게 다릅니다" 패턴 (예: "연 200만원 세금 0원?!", "체크카드 쓰면 손해라고요?")',
          'Life Hacks': '"의외로 모르는" 또는 "X분 만에" 패턴 (예: "의외로 잘 모르는 생활꿀팁", "5분 만에 해결")',
          'Quick Facts': '"실화임?" 또는 "알고 보면" + 충격 사실 패턴 (예: "실수로 발명됐는데 지금 없으면 못 삽니다", "언어가 달라지면 생각도 달라집니다 😱")',
          'AI & Technology': '즉시 써먹는 구체적 도구명 + "몰랐으면 큰일 날뻔" 패턴 (예: "ChatGPT 이 명령어 모르면 시간 낭비", "다들 몰래 쓰는 AI 기능")',
        };
        const formula = titleFormula[category.name] ?? '숫자 + 감탄사 + "모르면 손해" 패턴';

        prompt = `당신은 조회수 높은 유튜브 쇼츠 크리에이터입니다.
카테고리: ${category.name} / 주제: ${subTopic}
${avoidList}${analyticsBlock}

제목 공식 (반드시 적용): ${formula}

스크립트 규칙:
- 첫 문장: 충격/질문/반전으로 즉시 시선 잡기 (시청자가 3초 안에 멈추게)
- 구체적 숫자/금액/기간 2개 이상 포함
- 번호매기기 절대 금지 (1. 2. 3. 또는 첫째, 둘째 금지)
- 마지막 문장: "좋아요와 구독 부탁드려요!"

JSON만 응답:
{
  "category": "${category.name}",
  "title": "위 제목 공식 적용 (최대 70자, #Shorts 포함)",
  "description": "영상 설명 (300~500자, 해시태그 7개+, #Shorts #쇼츠 필수)",
  "script": "45~55초 나레이션 (구어체, 숫자 2개+, 자연스러운 문어체 금지, 마지막 '좋아요와 구독 부탁드려요!')",
  "tags": ["태그1","태그2","태그3","태그4","태그5","Shorts","쇼츠"],
  "pexelsQuery": "3-5 English Pexels search keywords"
}`;
      }
    }

    const message = await this.client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 1400,
      messages: [{ role: 'user', content: prompt }],
    });

    const text = message.content[0].type === 'text' ? message.content[0].text : '';
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error(`Claude 응답 파싱 실패: ${text.slice(0, 200)}`);

    // 제어문자 제거 후 파싱 (스크립트 내 줄바꿈 등 특수문자 방어)
    const cleaned = jsonMatch[0].replace(/[ -]/g, (c) =>
      c === '\n' || c === '\r' || c === '\t' ? c : '',
    );
    let parsed: GeneratedContent;
    try {
      parsed = JSON.parse(cleaned) as GeneratedContent;
    } catch {
      // 줄바꿈이 JSON string 안에 그대로 들어간 경우 추가 정제
      const fixed = cleaned.replace(/:\s*"([\s\S]*?)(?<!\\)"/g, (_, v) =>
        `: "${v.replace(/\n/g, '\\n').replace(/\r/g, '').replace(/\t/g, ' ')}"`,
      );
      parsed = JSON.parse(fixed) as GeneratedContent;
    }
    const validCategory = CATEGORIES.find((c) => c.name === parsed.category)?.name ?? this.getTodayCategory().name;
    return { ...parsed, category: validCategory, pexelsQuery: parsed.pexelsQuery ?? validCategory.toLowerCase() };
  }
}
