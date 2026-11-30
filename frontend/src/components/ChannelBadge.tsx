import { CHANNELS, useChannelStore } from '../stores/channelStore';

// 페이지 제목 옆 현재 채널 표시 (어느 채널 데이터를 보고 있는지)
export function ChannelBadge() {
  const channel = useChannelStore((s) => s.channel);
  const c = CHANNELS.find((x) => x.id === channel)!;
  return (
    <span className="inline-flex items-center gap-1.5 ml-2 align-middle px-2 py-0.5 rounded-full border border-zinc-700 bg-zinc-900 text-xs font-medium text-zinc-300">
      <span className="w-2 h-2 rounded-full" style={{ background: c.color }} />
      {c.name}
    </span>
  );
}
