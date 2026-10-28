import { NavLink } from 'react-router-dom';

const NAV = [
  { to: '/',        label: '대시보드',    icon: '◈' },
  { to: '/candidates', label: '콘텐츠 승인', icon: '✅' },
  { to: '/history', label: '업로드 기록', icon: '◉' },
  { to: '/agents',  label: '에이전트 오피스', icon: '🏢' },
  { to: '/analytics', label: '채널 분석', icon: '📊' },
];

export function Sidebar() {
  return (
    <aside className="w-56 shrink-0 bg-zinc-950 border-r border-zinc-800 flex flex-col">
      <div className="px-5 py-6 border-b border-zinc-800">
        <div className="flex items-center gap-2">
          <span className="text-red-500 text-xl">▶</span>
          <span className="font-bold text-white text-sm">Shorts Auto</span>
        </div>
        <p className="text-xs text-zinc-500 mt-1">YouTube 자동 업로드</p>
      </div>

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
        <p className="text-xs text-zinc-600">매일 오전 10시 KST 자동 업로드</p>
      </div>
    </aside>
  );
}
