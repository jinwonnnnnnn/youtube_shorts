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
    keywords: 'AI 기술, ChatGPT 활용법, 자동화 도구, 앱 꿀팁, 생산성 도구',
    targetAge: '20-40대 직장인/대학생',
    uploadHour: 19,
    uploadMinute: 0,
    cronExpression: '0 10 * * *',
    subTopics: [
      'ChatGPT 프롬프트 꿀팁',
      'Notion AI 활용법',
      'Perplexity vs Google 비교',
      'Claude AI 실전 사용법',
      '무료 AI 도구 TOP 5',
      'AI로 PPT 자동 완성',
      'Midjourney 이미지 생성',
      'AI 코딩 도구 Cursor 사용법',
      'AI로 유튜브 자막 자동 생성',
      '챗봇으로 영어 회화 연습',
      'AI 번역기 DeepL vs 파파고',
      'Gemini 실전 활용법',
      'AI로 이력서 자동 작성',
      '음성 AI 클로바 노트 활용',
      'AI 요약 도구 비교',
    ],
  },
  {
    name: 'Finance Tips',
    keywords: '재테크 입문, 절약 노하우, 주식 기초, 경제 상식, 부자 습관',
    targetAge: '30-40대 직장인',
    uploadHour: 12,
    uploadMinute: 0,
    cronExpression: '0 3 * * *',
    subTopics: [
      '월급 300만원 저축 공식',
      '적금 vs ETF 비교',
      '신용카드 캐시백 극대화',
      '청약통장 100% 활용법',
      '연말정산 환급 극대화 꿀팁',
      '소비 습관 바꾸는 3가지 법칙',
      '주식 초보 첫 계좌 개설법',
      '비상금 얼마나 모아야 하나',
      '자동이체로 강제 저축하는 법',
      '체크카드 vs 신용카드 선택법',
      '파킹통장 최고금리 비교',
      'ISA 계좌 절세 활용법',
      '월세 vs 전세 득실 계산법',
      '물가 상승기 현금 지키는 법',
      '사회초년생 첫 재테크 순서',
    ],
  },
  {
    name: 'Health & Fitness',
    keywords: '빠른 운동 루틴, 건강 식습관, 멘탈 관리, 수면 꿀팁, 스트레스 해소',
    targetAge: '20-40대 건강관심층',
    uploadHour: 7,
    uploadMinute: 0,
    cronExpression: '0 22 * * *',
    subTopics: [
      '5분 아침 스트레칭 루틴',
      '직장인 점심 건강식 선택법',
      '수면의 질 높이는 습관 3가지',
      '탄수화물 끊지 말고 이렇게',
      '하루 물 2L 마시는 꿀팁',
      '번아웃 극복하는 멘탈 루틴',
      '집에서 하는 10분 코어 운동',
      '커피 하루 몇 잔이 적당한가',
      '눈 피로 푸는 20-20-20 법칙',
      '단백질 하루 섭취량 계산법',
      '걷기 운동 vs 달리기 비교',
      '잠 못 자는 밤 빠르게 잠드는 법',
      '스마트폰 목 자세 교정 루틴',
      '점심 후 졸음 없애는 방법',
      '스트레스 호르몬 줄이는 습관',
    ],
  },
  {
    name: 'Life Hacks',
    keywords: '생활 꿀팁, 시간 절약, 청소 꿀팁, 요리 꿀팁, 돈 절약',
    targetAge: '20-30대 전반',
    uploadHour: 21,
    uploadMinute: 0,
    cronExpression: '0 12 * * *',
    subTopics: [
      '냉장고 정리 완벽 공식',
      '세탁기 냄새 제거 비법',
      '1주일 식비 5만원으로 줄이기',
      '아마존/쿠팡 최저가 구매 타이밍',
      '멀티탭 전기세 아끼는 법',
      '이삿짐 혼자 싸는 효율 순서',
      '유통기한 vs 소비기한 차이',
      '택배 박스 재활용 꿀팁',
      '화장실 물때 5분 만에 제거',
      '집중력 올리는 공부 환경 세팅',
      '중고거래 사기 안 당하는 법',
      '구독 서비스 줄이는 점검법',
      '스마트폰 배터리 오래 쓰는 법',
      '옷 구김 다리미 없이 펴는 법',
      '냄비 태웠을 때 5분 복구법',
    ],
  },
  {
    name: 'Quick Facts',
    keywords: '놀라운 사실, 심리학 꿀팁, 과학 상식, 역사 비하인드, 뇌과학',
    targetAge: '10-20대',
    uploadHour: 22,
    uploadMinute: 0,
    cronExpression: '0 13 * * *',
    subTopics: [
      '인간 뇌의 놀라운 착각 3가지',
      '역사 속 믿기 힘든 우연의 일치',
      '심리학이 증명한 첫인상의 비밀',
      '동물 세계의 충격적인 생존 전략',
      '우주에서 가장 이상한 행성',
      '실제로 존재했던 말도 안 되는 법률',
      '과학이 증명한 행복 공식',
      '색깔이 사람 심리에 미치는 영향',
      '천재들의 공통된 수면 습관',
      '언어가 생각 방식을 바꾸는 방법',
      '물이 사실 이상한 물질인 이유',
      '인류 역사 바꾼 발명의 우연',
      '착시 현상이 생기는 뇌과학 원리',
      '숫자 13이 불길한 진짜 이유',
      '기억이 사실과 다른 이유',
    ],
  },
  {
    name: 'Funny Stories',
    keywords: '웃긴썰, 직장썰, 연애썰, 황당한 일상, 공감썰, 커뮤니티 썰',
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
1. 제목이 클릭 안 되면 아무 의미 없음. "실화임", "결말 충격", "진짜 말이 됨?", "이게 말이 돼?" 같은 후킹 필수
2. 스크립트는 친구한테 카톡으로 웃긴 일 전해주는 말투로. 격식 없이, 생동감 있게
3. 구체적인 디테일이 웃음 포인트 (금액, 시간, 대사, 표정 등 상상되게 묘사)
4. 반전이나 황당한 결말이 반드시 있어야 함 — 예상 가능한 결말은 재미없음
5. 실제로 일어날 법한 상황 (너무 황당하면 공감 안 됨, 너무 평범하면 재미없음)

좋은 예시 스크립트 스타일:
"야 이거 진짜 오늘 있었던 일인데. 우리 팀장이 회식 장소 자기가 고른다고 했잖아요. 근데 갑자기 저한테 전화가 왔어요. 나 지금 배탈 났다고. 그러면서 하는 말이... 너희끼리 가서 먹어. 근데 영수증은 내 이름으로 끊어놔. 아니 이게 무슨 소리야. 본인이 고른 식당을 본인이 안 가면서 결제는 본인 이름으로?? 결국 팀장 없이 팀장 카드로 소고기 먹었습니다. 공감되면 좋아요 눌러요~"

JSON만 응답 (다른 텍스트 절대 없이):
{
  "category": "Funny Stories",
  "title": "보는 순간 클릭하게 만드는 제목 (최대 60자, 궁금증/충격/공감 유발, #Shorts 포함)",
  "description": "영상 설명 (300~500자, 해시태그 7개+, #Shorts #쇼츠 #웃긴썰 #공감썰 #실화 필수)",
  "script": "45~55초 나레이션. 구어체 친구한테 말하듯. 짧은 문장. 대화 직접 인용. 반전 결말. 마무리 '공감되면 좋아요 눌러요~'",
  "tags": ["웃긴썰","공감썰","실화","황당","직장썰","Shorts","쇼츠"],
  "pexelsQuery": "3-5 English Pexels keywords matching the scene (e.g. office coworkers laughing, restaurant bill, street surprise)"
}`;
      } else {
        prompt = `당신은 조회수 높은 유튜브 쇼츠 크리에이터입니다.
카테고리: ${category.name} / 주제: ${subTopic}
${avoidList}${analyticsBlock}

JSON만 응답:
{
  "category": "${category.name}",
  "title": "클릭 유도 제목 (최대 70자, #Shorts 포함)",
  "description": "영상 설명 (300~500자, 해시태그 7개+, #Shorts #쇼츠 필수)",
  "script": "45~55초 나레이션 (구어체, 숫자 2개+, 번호매기기 절대 금지, 마지막 '좋아요와 구독 부탁드려요!')",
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
