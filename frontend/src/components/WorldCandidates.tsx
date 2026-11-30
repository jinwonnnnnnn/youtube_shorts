import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type WorldCandidate } from '../lib/api';

// 어라운드월드 후보 — 해외 유튜브 인기 쇼츠 + 한국어 초안.
// 원작자에게 DM으로 허락받고 "허락받음" 체크 → 매일 19:00에 하나씩 업로드 (Discord 알림 링크로도 체크 가능)
const STATUS: Record<string, { label: string; cls: string }> = {
  PENDING: { label: '대기', cls: 'bg-zinc-800 text-zinc-300' },
  MAKING: { label: '제작 중…', cls: 'bg-blue-950 text-blue-300' },
  USED: { label: '업로드 완료', cls: 'bg-green-950 text-green-300' },
  FAILED: { label: '실패', cls: 'bg-red-950 text-red-300' },
};
const fmtViews = (n: number) => (n >= 10_000 ? `${Math.round(n / 1_000) / 10}만` : n.toLocaleString());

function Card({ c, onChange }: { c: WorldCandidate; onChange: () => void }) {
  const [title, setTitle] = useState(c.draftTitle ?? '');
  const [script, setScript] = useState(c.draftScript ?? '');
  const dirty = title !== (c.draftTitle ?? '') || script !== (c.draftScript ?? '');
  const update = useMutation({ mutationFn: (b: Parameters<typeof api.world.update>[1]) => api.world.update(c.id, b), onSuccess: onChange });
  const upload = useMutation({ mutationFn: () => api.world.upload(c.id), onSettled: onChange });
  const reject = useMutation({ mutationFn: () => api.world.reject(c.id), onSuccess: onChange });
  const st = STATUS[c.status] ?? STATUS.PENDING;
  const editable = c.status === 'PENDING' || c.status === 'FAILED';
  const input = 'w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-sm text-white focus:outline-none focus:border-zinc-500 disabled:opacity-60';

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-2">
      <div className="flex gap-3">
        {c.thumbnailUrl && (
          <a href={c.videoUrl} target="_blank" rel="noreferrer" className="shrink-0">
            <img src={c.thumbnailUrl} alt="" className="w-20 h-28 object-cover rounded-lg" loading="lazy" />
          </a>
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <a href={c.videoUrl} target="_blank" rel="noreferrer" className="text-xs text-zinc-400 line-clamp-2 hover:underline">원본: {c.title}</a>
            <span className={`shrink-0 text-[11px] px-2 py-0.5 rounded-full ${st.cls}`}>{st.label}</span>
          </div>
          <p className="text-xs text-zinc-500">
            조회수 {fmtViews(c.views)} · <a href={c.channelUrl} target="_blank" rel="noreferrer" className="text-zinc-300 underline">{c.channelTitle}</a> ← DM
          </p>
          {c.status === 'USED' && c.uploadUrl && <a href={c.uploadUrl} target="_blank" rel="noreferrer" className="text-xs text-green-400 underline">올라간 영상 보기</a>}
          {c.status === 'FAILED' && c.error && <p className="text-xs text-red-400 line-clamp-2">{c.error}</p>}
        </div>
      </div>
      <label className="block">
        <span className="text-[11px] text-zinc-500">제목</span>
        <input className={input} value={title} disabled={!editable} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="block">
        <span className="text-[11px] text-zinc-500">대본</span>
        <textarea className={`${input} h-28 resize-y`} value={script} disabled={!editable} onChange={(e) => setScript(e.target.value)} />
      </label>
      {editable && (
        <div className="flex flex-wrap items-center gap-2">
          {dirty && (
            <button onClick={() => update.mutate({ draftTitle: title, draftScript: script })}
              className="px-3 py-1.5 rounded-lg text-xs bg-zinc-700 hover:bg-zinc-600 text-white">수정 저장</button>
          )}
          <label className="flex items-center gap-1.5 text-sm text-zinc-200 mr-auto">
            <input type="checkbox" checked={c.permitted} onChange={(e) => update.mutate({ permitted: e.target.checked })} />
            원작자 허락받음 <span className="text-xs text-zinc-500">(19:00 자동 업로드)</span>
          </label>
          <button onClick={() => upload.mutate()} disabled={!c.permitted || dirty || upload.isPending}
            title={!c.permitted ? '허락받음 체크 후 가능' : dirty ? '수정 저장 먼저' : ''}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white disabled:bg-zinc-800 disabled:text-zinc-500">
            {upload.isPending ? '제작 중…' : '지금 업로드'}
          </button>
          <button onClick={() => reject.mutate()} className="px-2 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-white hover:bg-zinc-800">제외</button>
        </div>
      )}
    </div>
  );
}

export function WorldCandidates() {
  const qc = useQueryClient();
  const { data: list = [], isLoading } = useQuery({
    queryKey: ['world', 'candidates'],
    queryFn: api.world.candidates,
    refetchInterval: (q) => ((q.state.data ?? []).some((c) => c.status === 'MAKING') ? 10_000 : 60_000),
  });
  const invalidate = () => qc.invalidateQueries({ queryKey: ['world', 'candidates'] });
  const discover = useMutation({ mutationFn: api.world.discover, onSuccess: invalidate });
  const visible = list.filter((c) => c.status !== 'REJECTED');

  return (
    <div className="mt-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-zinc-400">
          해외 유튜브 인기 쇼츠 후보와 한국어 초안이에요. 원작자 채널에 DM으로 허락받고 <b className="text-zinc-200">원작자 허락받음</b>을 체크하면 매일 19:00에 하나씩 올라가요. 체크된 게 없으면 커먼즈 영상이 올라가요. 매일 09:00 새 후보를 Discord로도 보내드려요.
        </p>
        <button onClick={() => discover.mutate()} disabled={discover.isPending}
          className="shrink-0 px-3 py-2 rounded-lg text-sm bg-zinc-800 hover:bg-zinc-700 text-white disabled:opacity-50">
          {discover.isPending ? '찾는 중… (1~2분)' : '🔍 새 후보 찾기'}
        </button>
      </div>
      {isLoading && <p className="text-sm text-zinc-500">불러오는 중…</p>}
      {!isLoading && !visible.length && <p className="text-sm text-zinc-500 bg-zinc-900 border border-zinc-800 rounded-xl p-5">아직 후보가 없어요. "새 후보 찾기"를 눌러주세요.</p>}
      <div className="grid lg:grid-cols-2 gap-3">
        {visible.map((c) => <Card key={`${c.id}:${c.draftTitle}:${c.draftScript}`} c={c} onChange={invalidate} />)}
      </div>
    </div>
  );
}
