// 업로드 직후 참여 유도 댓글 — 순수 함수 (engagement.spec.ts)
// 12/09 목표(구독 10만·영상당 1만+) 계획: 댓글 수는 추천 신호 → 채널 주인이 질문 댓글을 먼저 남김

// Claude 응답 정리: 따옴표·접두어 제거, 한 줄, 120자 이내. 비면 null
export function cleanComment(raw: string): string | null {
  const t = raw
    .split('\n').map((l) => l.trim()).filter(Boolean)[0] ?? '';
  const c = t.replace(/^(댓글|comment)\s*[:：]\s*/i, '').replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
  if (c.length < 8) return null;
  return c.length > 120 ? c.slice(0, 119) + '…' : c;
}

// 생성 실패 시 기본 질문 (채널 성격별)
export function fallbackComment(kind: 'story' | 'world'): string {
  return kind === 'story'
    ? '여러분이 이 상황이었다면 어떻게 하셨을 것 같나요? 댓글로 알려주세요 👇'
    : '이거 처음 보신 분? 여러분 나라·동네엔 비슷한 게 있나요? 👇';
}
