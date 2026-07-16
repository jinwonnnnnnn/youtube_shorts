import type Anthropic from '@anthropic-ai/sdk';

// Claude에게 제공하는 YouTube 분석 도구 정의
export const YOUTUBE_AGENT_TOOLS: Anthropic.Tool[] = [
  {
    name: 'search_trending_shorts',
    description: '특정 키워드/카테고리의 유튜브 트렌딩 쇼츠를 검색합니다. 경쟁 채널 분석 및 인기 주제 파악에 사용.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '검색 키워드' },
        maxResults: { type: 'number', description: '결과 수 (기본 10)', default: 10 },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_channel_videos',
    description: '우리 채널의 최근 업로드 영상 목록과 기본 통계(조회수, 좋아요)를 가져옵니다.',
    input_schema: {
      type: 'object',
      properties: {
        maxResults: { type: 'number', description: '가져올 영상 수 (기본 10)', default: 10 },
      },
    },
  },
  {
    name: 'get_upload_db_history',
    description: 'DB에 저장된 업로드 이력과 카테고리별 성과를 가져옵니다.',
    input_schema: {
      type: 'object',
      properties: {
        days: { type: 'number', description: '최근 N일 데이터 (기본 30)', default: 30 },
      },
    },
  },
  {
    name: 'search_competitor_channels',
    description: '특정 카테고리의 경쟁 채널을 검색하고 구독자 수/영상 수를 비교합니다.',
    input_schema: {
      type: 'object',
      properties: {
        category: { type: 'string', description: '검색할 카테고리 (예: AI 쇼츠, 재테크 쇼츠)' },
        maxResults: { type: 'number', description: '결과 수 (기본 5)', default: 5 },
      },
      required: ['category'],
    },
  },
  {
    name: 'get_video_details',
    description: '특정 YouTube 영상의 상세 통계(조회수, 좋아요, 댓글, 태그)를 가져옵니다.',
    input_schema: {
      type: 'object',
      properties: {
        videoId: { type: 'string', description: 'YouTube 영상 ID' },
      },
      required: ['videoId'],
    },
  },
];
