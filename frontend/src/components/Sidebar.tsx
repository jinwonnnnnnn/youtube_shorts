import { NavLink } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CHANNELS, useChannelStore } from '../stores/channelStore';

const NAV = [
  { to: '/',        label: '대시보드',    icon: '◈' },
  { to: '/candidates', label: '콘텐츠 승인', icon: '✅' },
  { to: '/history', label: '업로드 기록', icon: '◉' },
  { to: '/agents',  label: '에이전트 오피스', icon: '🏢' },
  { to: '/analytics', label: '채널 분석', icon: '📊' },
];

// 채널 전환 — 대시보드·업로드 기록·채널 분석이 선택한 채널 기준으로 바뀜
function ChannelSwitcher() {
  const { channel, setChannel } = useChannelStore();
  const qc = useQueryClient();
  return (
    <div className="px-3 pt-3" role="tablist" aria-label="채널 선택">
      <p className="px-2 pb-1.5 text-[11px] text-zinc-500">채널</p>
      <div className="space-y-1">
        {CHANNELS.map((c) => {
          const active = c.id === channel;
          return (
            <button
              key={c.id}
              role="tab"
              aria-selected={active}
              onClick={() => { if (!active) { setChannel(c.id); qc.invalidateQueries(); } }}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors border ${
                active ? 'bg-zinc-900 border-zinc-700' : 'border-transparent hover:bg-zinc-900/60'
              }`}
            >
              <span className="w-7 h-7 rounded-full grid place-items-center text-xs font-bold text-white shrink-0" style={{ background: c.color }}>
                {c.name[0]}
              </span>
              <span className="min-w-0">
                <span className={`block text-sm truncate ${active ? 'text-white font-semibold' : 'text-zinc-400'}`}>{c.name}</span>
                <span className="block text-[11px] text-zinc-500 truncate">{c.desc}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Sidebar() {
  const channel = useChannelStore((s) => s.channel);
  const current = CHANNELS.find((c) => c.id === channel)!;
  return (
    <aside className="w-56 shrink-0 bg-zinc-950 border-r border-zinc-800 flex flex-col">
      <div className="px-5 py-6 border-b border-zinc-800">
        <div className="flex items-center gap-2">
          <span className="text-red-500 text-xl">▶</span>
          <span className="font-bold text-white text-sm">Shorts Auto</span>
        </div>
        <p className="text-xs text-zinc-500 mt-1">YouTube 자동 업로드</p>
      </div>

      <ChannelSwitcher />

      <nav className="flex-1 p-3 space-y-1">
        {NAV.map(({ to, label, icon }) => (
          <NavLink
            key={to}
            to={to}
            end
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                isActive
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
              }`
            }
          >
            <span>{icon}</span>
            {label}
          </NavLink>
        ))}
      </nav>

      <div className="p-4 border-t border-zinc-800">
        <p className="text-xs text-zinc-600">{current.schedule}</p>
      </div>
    </aside>
  );
}
