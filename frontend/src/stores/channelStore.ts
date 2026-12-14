import { create } from 'zustand';

// 대시보드 채널 전환 (계정 전환) — 선택은 브라우저에 기억 (저장 실패해도 동작)
export type ChannelId = 'main' | 'world';

export const CHANNELS: { id: ChannelId; name: string; desc: string; schedule: string; color: string }[] = [
  { id: 'main', name: '땃쥐노땃쥐', desc: '썰 · AI 일러스트', schedule: '매일 17:00 KST 자동 업로드', color: '#d95926' },
  { id: 'world', name: '올인포월드', desc: '해외 지식 · 실사 영상', schedule: '매일 19:00 KST 자동 업로드 (12/7~9는 12:00 추가)', color: '#3987e5' },
];

const KEY = 'shorts.channel';
const initial = (): ChannelId => {
  // ?channel=world 링크로 바로 열기 (Discord 알림 등)
  const q = new URLSearchParams(window.location.search).get('channel');
  if (q === 'world' || q === 'main') return q;
  try {
    const v = localStorage.getItem(KEY);
    return v === 'world' ? 'world' : 'main';
  } catch {
    return 'main';
  }
};

export const useChannelStore = create<{ channel: ChannelId; setChannel: (c: ChannelId) => void }>((set) => ({
  channel: initial(),
  setChannel: (channel) => {
    try { localStorage.setItem(KEY, channel); } catch { /* 저장 불가 환경 무시 */ }
    set({ channel });
  },
}));
