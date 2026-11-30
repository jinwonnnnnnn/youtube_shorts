import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';

// 어라운드월드 후보 — 해외 유튜브 인기 쇼츠. 원작자에게 DM으로 허락받은 뒤 "허락받았어요" → 더빙·자막 입혀 업로드
const STATUS: Record<string, { label: string; cls: string }> = {
  PENDING: { label: '허락 대기', cls: 'bg-zinc-800 text-zinc-300' },
  MAKING: { label: '제작 중…', cls: 'bg-blue-950 text-blue-300' },
  USED: { label: '업로드 완료', cls: 'bg-green-950 text-green-300' },
  FAILED: { label: '실패', cls: 'bg-red-950 text-red-300' },
  REJECTED: { label: '제외', cls: 'bg-zinc-900 text-zinc-500' },
};

const fmtViews = (n: number) => (n >= 10_000 ? `${Math.round(n / 1_000) / 10}만` : n.toLocaleString());

export function WorldCandidates() {
  const qc = useQueryClient();
  const { data: list = [], isLoading } = useQuery({
    queryKey: ['world', 'candidates'],
    queryFn: api.world.candidates,
    refetchInterval: (q) => ((q.state.data ?? []).some((c) => c.status === 'MAKING') ? 10_000 : 60_000),
  });
  const invalidate = () => qc.invalidateQueries({ queryKey: ['world', 'candidates'] });
  const discover = useMutation({ mutationFn: api.world.discover, onSuccess: invalidate });
  const permit = useMutation({ mutationFn: api.world.permit, onSuccess: invalidate });
  const reject = useMutation({ mutationFn: api.world.reject, onSuccess: invalidate });
  const visible = list.filter((c) => c.status !== 'REJECTED');

  return (
    <div className="mt-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-zinc-400">
          해외 유튜브 인기 쇼츠 후보예요. 원작자 채널에 DM으로 허락을 받은 뒤 <b className="text-zinc-200">허락받았어요</b>를 누르면 한국어 더빙·자막을 입혀 어라운드월드에 올려요.
        </p>
        <button onClick={() => discover.mutate()} disabled={discover.isPending}
          className="shrink-0 px-3 py-2 rounded-lg text-sm bg-zinc-800 hover:bg-zinc-700 text-white disabled:opacity-50">
          {discover.isPending ? '찾는 중…' : '🔍 새 후보 찾기'}
        </button>
      </div>
      {isLoading && <p className="text-sm text-zinc-500">불러오는 중…</p>}
      {!isLoading && !visible.length && <p className="text-sm text-zinc-500 bg-zinc-900 border border-zinc-800 rounded-xl p-5">아직 후보가 없어요. "새 후보 찾기"를 눌러주세요 (매일 09:00 자동).</p>}
      <div className="grid sm:grid-cols-2 gap-3">
        {visible.map((c) => {
          const st = STATUS[c.status] ?? STATUS.PENDING;
          const canPermit = c.status === 'PENDING' || c.status === 'FAILED';
          return (
            <div key={c.id} className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden flex">
              {c.thumbnailUrl && (
                <a href={c.videoUrl} target="_blank" rel="noreferrer" className="shrink-0">
                  <img src={c.thumbnailUrl} alt="" className="w-28 h-full object-cover" loading="lazy" />
                </a>
              )}
              <div className="p-3 min-w-0 flex-1 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <a href={c.videoUrl} target="_blank" rel="noreferrer" className="text-sm text-white font-medium line-clamp-2 hover:underline">{c.title}</a>
                  <span className={`shrink-0 text-[11px] px-2 py-0.5 rounded-full ${st.cls}`}>{st.label}</span>
                </div>
                <p className="text-xs text-zinc-500">
                  조회수 {fmtViews(c.views)} · <a href={c.channelUrl} target="_blank" rel="noreferrer" className="text-zinc-300 underline">{c.channelTitle}</a> (DM 보내기)
                </p>
                {c.status === 'FAILED' && c.error && <p className="text-xs text-red-400 line-clamp-2">{c.error}</p>}
                {c.status === 'USED' && c.uploadUrl && <a href={c.uploadUrl} target="_blank" rel="noreferrer" className="text-xs text-green-400 underline">올라간 영상 보기</a>}
                {canPermit && (
                  <div className="flex gap-2 pt-1">
                    <button onClick={() => permit.mutate(c.id)} disabled={permit.isPending}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-50">
                      ✅ 허락받았어요 → 업로드
                    </button>
                    <button onClick={() => reject.mutate(c.id)} className="px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-white hover:bg-zinc-800">제외</button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
