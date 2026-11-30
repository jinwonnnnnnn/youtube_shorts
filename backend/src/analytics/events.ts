// 채널 운영 변경 이벤트 — 분석 차트에 표시하고, 분석 에이전트가 하락 시점과 대조하는 데 사용
// ⚠️ 전략·설정·운영 조치(그림체·목소리·스케줄 변경, 대량 삭제 등)를 할 때 여기에 한 줄 추가 (WORKLOG와 같은 커밋)
export interface ChannelEvent {
  date: string;  // YYYY-MM-DD (KST 기준 적용일)
  label: string;
}

export const CHANNEL_EVENTS: ChannelEvent[] = [
  { date: '2026-11-14', label: '저조 영상 13개 일괄 삭제' },
  { date: '2026-11-15', label: '대본 25~40초 규칙' },
  { date: '2026-11-17', label: '선화+Chirp 전환' },
  { date: '2026-11-20', label: '파스텔+coral 복귀' },
  { date: '2026-11-26', label: '색 선화(검정 배경) + 목소리 alloy 전환' },
  { date: '2026-12-01', label: '7일 300뷰 미만 6개 삭제 + 매일 정리' },
];
