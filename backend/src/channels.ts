// 운영 채널 정의 — 업로드·스케줄·분석·대시보드를 채널별로 분리 (2026-12-01 2번 채널 추가)
// 12/14: world = 올인포월드(새 채널). 이전 2번 채널 '올인원' 기록은 Upload.channel='allinone'으로 보관, 토큰은 YOUTUBE_REFRESH_TOKEN_ALLINONE에 보관(미사용)
export type ChannelId = 'main' | 'world';

export const CHANNELS: Record<ChannelId, { name: string; tokenEnv: string; desc: string }> = {
  main: { name: '땃쥐노땃쥐', tokenEnv: 'YOUTUBE_REFRESH_TOKEN', desc: '썰 (AI 일러스트)' },
  world: { name: '올인포월드', tokenEnv: 'YOUTUBE_REFRESH_TOKEN_2', desc: '해외 지식·호기심 (실사 영상)' },
};

export const CHANNEL_IDS = Object.keys(CHANNELS) as ChannelId[];

export function toChannelId(v: unknown): ChannelId {
  return typeof v === 'string' && v in CHANNELS ? (v as ChannelId) : 'main';
}

// 2번 채널 카테고리 (TTS 말투·YouTube 카테고리·자막 테마 키)
export const WORLD_CATEGORY = '해외지식';
