import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';

export interface CategoryConfig {
  name: string;
  keywords: string;
  targetAge: string;
  uploadHour: number; // KST 24시간제
  uploadMinute: number;
  cronExpression: string; // UTC 기준
}

// 카테고리별 타겟 연령 및 최적 업로드 시간 (KST)
export const CATEGORIES: CategoryConfig[] = [
  {
    name: 'AI & Technology',
    keywords: 'AI 기술, ChatGPT 활용법, 자동화 도구, 앱 꿀팁, 생산성 도구',
    targetAge: '20-40대 직장인/대학생',
    uploadHour: 19,   // 퇴근 후
    uploadMinute: 0,
    cronExpression: '0 10 * * *', // 19:00 KST = 10:00 UTC
  },
  {
    name: 'Finance Tips',
    keywords: '재테크 입문, 절약 노하우, 주식 기초, 경제 상식, 부자 습관',
    targetAge: '30-40대 직장인',
    uploadHour: 12,   // 점심시간
    uploadMinute: 0,
    cronExpression: '0 3 * * *', // 12:00 KST = 03:00 UTC
  },
  {
    name: 'Health & Fitness',
    keywords: '빠른 운동 루틴, 건강 식습관, 멘탈 관리, 수면 꿀팁, 스트레스 해소',
    targetAge: '20-40대 건강관심층',
    uploadHour: 7,    // 아침 운동 시간대
    uploadMinute: 0,
    cronExpression: '0 22 * * *', // 07:00 KST = 22:00 UTC (전날)
  },
  {
    name: 'Life Hacks',
    keywords: '생활 꿀팁, 시간 절약, 청소 꿀팁, 요리 꿀팁, 돈 절약',
    targetAge: '20-30대 전반',
    uploadHour: 21,   // 저녁 여유시간
    uploadMinute: 0,
    cronExpression: '0 12 * * *', // 21:00 KST = 12:00 UTC
  },
  {
    name: 'Quick Facts',
    keywords: '놀라운 사실, 심리학 꿀팁, 과학 상식, 역사 비하인드, 뇌과학',
    targetAge: '10-20대',
    uploadHour: 22,   // 늦은 밤 (학생 취침 전)
    uploadMinute: 0,
    cronExpression: '0 13 * * *', // 22:00 KST = 13:00 UTC
  },
];

export interface GeneratedContent {
  title: string;
  description: string;
  script: string;
  category: string;
  tags: string[];
}

@Injectable()
export class ContentService {
  private readonly logger = new Logger(ContentService.name);
  private readonly client: Anthropic;
  private categoryIndex = 0;

  constructor(private readonly config: ConfigService) {
    this.client = new Anthropic({ apiKey: config.getOrThrow('ANTHROPIC_API_KEY') });
  }

  getTodayCategory(): CategoryConfig {
    // 날짜 기반으로 5일 주기 카테고리 결정 (재시작해도 일관성 유지)
    const daysSinceEpoch = Math.floor(Date.now() / 86_400_000);
    return CATEGORIES[daysSinceEpoch % CATEGORIES.length];
  }

  async generateContent(categoryOverride?: string): Promise<GeneratedContent> {
    const category = categoryOverride
      ? CATEGORIES.find((c) => c.name === categoryOverride) ?? this.getTodayCategory()
      : CATEGORIES[this.categoryIndex++ % CATEGORIES.length];

    this.logger.log(`콘텐츠 생성: ${category.name} (타겟: ${category.targetAge})`);

    const message = await this.client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 1024,
      messages: [
        {
          role: 'user',
          content: `당신은 조회수 높은 유튜브 쇼츠 콘텐츠 전문 크리에이터입니다.

카테고리: ${category.name}
타겟 시청자: ${category.targetAge}
키워드: ${category.keywords}

아래 JSON 형식으로만 응답하세요:
{
  "title": "호기심을 자극하는 제목 (최대 80자, #Shorts 포함)",
  "description": "영상 설명 (최대 500자, 해시태그 5개 이상, #Shorts 필수)",
  "script": "45~55초 분량 나레이션 스크립트 (${category.targetAge} 눈높이에 맞는 한국어 구어체, 강렬한 훅으로 시작)",
  "tags": ["태그1", "태그2", "태그3", "태그4", "태그5", "Shorts", "쇼츠"]
}

조건:
- 첫 3초 훅이 시청자를 잡아야 함
- 하나의 명확한 핵심 내용만 전달
- 구체적인 숫자/사례로 신뢰도 향상
- 마지막에 "좋아요와 구독 부탁드려요" 포함`,
        },
      ],
    });

    const text = message.content[0].type === 'text' ? message.content[0].text : '';
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('Claude 응답 파싱 실패');

    const parsed = JSON.parse(jsonMatch[0]) as Omit<GeneratedContent, 'category'>;
    return { ...parsed, category: category.name };
  }
}
