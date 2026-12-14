import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type WorldCandidate } from '../lib/api';

// 올인포월드 — 위: 업로드 예약 큐(날짜·순서 조정·취소), 아래: 후보(초안 확인·수정 → 허락받고 예약)
// 매일 19:00 KST 예약 1번이 올라가고, 예약이 없으면 커먼즈 무료 영상
const SOURCE_LABEL: Record<string, string> = { tiktok: '틱톡', instagram: '인스타', douyin: '더우인', youtube: '유튜브', other: '기타' };

function Risk({ text }: { text: string }) {
  const [msg, link] = text.split(' — ');
  return (
    <p className="text-xs text-amber-300 bg-amber-950/40 border border-amber-900/60 rounded-lg px-2.5 py-1.5">
      ⚠️ {msg}{link && <> — <a href={link} target="_blank" rel="noreferrer" className="underline">확인</a></>}
    </p>
  );
}

// 틱톡·인스타·더우인 링크로 후보 추가 (유튜브에 없는 원본이어야 노출됨)
function AddByLink({ onAdded }: { onAdded: () => void }) {
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const add = useMutation({
    mutationFn: () => api.world.add(url.trim(), note.trim() || undefined),
    onSuccess: (r) => {
      setMsg(r.ok ? { ok: true, text: r.riskNote ? `추가했어요. 다만 ⚠️ ${r.riskNote.split(' — ')[0]}` : '추가했어요 — 아래에서 초안 확인 후 예약하세요' } : { ok: false, text: r.error ?? '실패' });
      if (r.ok) { setUrl(''); setNote(''); onAdded(); }
    },
    onError: (e) => setMsg({ ok: false, text: e instanceof Error ? e.message : '요청 실패' }),
  });
  const input = 'bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-zinc-500';
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (url.trim()) add.mutate(); }} className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-2">
      <p className="text-xs text-zinc-400">틱톡·인스타·더우인에서 본 영상 링크를 넣으면 초안을 만들어 후보에 넣어요. <b className="text-zinc-300">유튜브에 이미 있는 영상은 재업로드로 판정돼 노출이 안 돼요</b> — 있으면 경고해 드려요.</p>
      <div className="flex flex-col sm:flex-row gap-2">
        <input className={`${input} flex-1`} type="url" required value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.tiktok.com/@…/video/…" />
        <input className={`${input} sm:w-56`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="메모 (선택: 무슨 영상인지)" />
        <button disabled={add.isPending || !url.trim()} className="px-3 py-1.5 rounded-lg text-sm font-medium bg-zinc-200 text-zinc-900 hover:bg-white disabled:opacity-50">
          {add.isPending ? '확인 중… (30초)' : '+ 후보 추가'}
        </button>
      </div>
      {msg && <p className={`text-xs ${msg.ok ? 'text-green-400' : 'text-red-400'}`}>{msg.text}</p>}
    </form>
  );
}

// 크리에이터 목록 — 매일 자동 발견·등록, 최근 영상 확인. "전체 허락" = 새 영상 자동 예약
function Creators() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const { data: list = [] } = useQuery({ queryKey: ['world', 'creators'], queryFn: api.world.creators, enabled: open });
  const inv = () => qc.invalidateQueries({ queryKey: ['world', 'creators'] });
  const upd = useMutation({ mutationFn: (a: { id: string; body: { blanketPermission?: boolean; active?: boolean } }) => api.world.updateCreator(a.id, a.body), onSuccess: inv });
  const add = useMutation({ mutationFn: () => api.world.addCreator(input.trim()), onSuccess: (r) => { if (r.ok) { setInput(''); inv(); } else alert(r.error); } });
  const blanket = list.filter((c) => c.blanketPermission).length;
  return (
    <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
      <button onClick={() => setOpen(!open)} className="w-full flex items-center justify-between text-left">
        <h2 className="text-sm font-semibold text-zinc-100">👤 틱톡 크리에이터 <span className="text-zinc-500 font-normal">· 매일 자동으로 찾아 등록하고 새 영상을 확인해요</span></h2>
        <span className="text-xs text-zinc-400">{open ? '접기' : `펼치기${blanket ? ` · 전체 허락 ${blanket}명` : ''}`}</span>
      </button>
      {open && (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-zinc-500">크리에이터에게 "앞으로 올리는 영상도 써도 될까요?"라고 한 번에 허락받으면 <b className="text-zinc-300">전체 허락</b>을 켜세요 — 그 크리에이터의 새 영상은 자동으로 예약돼요.</p>
          <form onSubmit={(e) => { e.preventDefault(); if (input.trim()) add.mutate(); }} className="flex gap-2">
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="@틱톡아이디 또는 프로필·영상 링크"
              className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-sm text-white placeholder-zinc-600 focus:outline-none" />
            <button className="px-3 py-1.5 rounded-lg text-xs bg-zinc-700 hover:bg-zinc-600 text-white">+ 등록</button>
          </form>
          {!list.length && <p className="text-xs text-zinc-500">아직 없어요. "새 후보 찾기"를 누르면 검색으로 찾은 크리에이터가 자동 등록돼요.</p>}
          <ul className="divide-y divide-zinc-800">
            {list.map((c) => (
              <li key={c.id} className={`flex items-center gap-3 py-2 ${c.active ? '' : 'opacity-50'}`}>
                <div className="min-w-0 flex-1">
                  <a href={c.profileUrl} target="_blank" rel="noreferrer" className="text-sm text-white hover:underline">@{c.handle}</a>
                  <p className="text-[11px] text-zinc-500 truncate">{c.foundVia ?? ''}</p>
                  {c.youtubeRisk && <p className="text-[11px] text-amber-300 truncate">⚠️ 유튜브에도 올림: {c.youtubeRisk.split(' — ')[0]}</p>}
                </div>
                <label className="flex items-center gap-1 text-xs text-zinc-300 shrink-0">
                  <input type="checkbox" checked={c.blanketPermission} onChange={(e) => upd.mutate({ id: c.id, body: { blanketPermission: e.target.checked } })} /> 전체 허락
                </label>
                <button onClick={() => upd.mutate({ id: c.id, body: { active: !c.active } })} className="text-xs text-zinc-400 hover:text-white shrink-0">{c.active ? '확인 끄기' : '다시 켜기'}</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

const fmtViews = (n: number) =>
  n >= 100_000_000 ? `${Math.round(n / 10_000_000) / 10}억` : n >= 10_000 ? `${Math.round(n / 10_000).toLocaleString()}만` : n.toLocaleString();

// i번째 예약이 올라갈 날짜 (KST 19:00 기준)
function slotLabel(i: number): string {
  const nowKst = new Date(Date.now() + 9 * 3600_000);
  const first = new Date(Date.UTC(nowKst.getUTCFullYear(), nowKst.getUTCMonth(), nowKst.getUTCDate()));
  if (nowKst.getUTCHours() >= 19) first.setUTCDate(first.getUTCDate() + 1);
  const d = new Date(first.getTime() + i * 86400_000);
  const days = Math.round((d.getTime() - Date.UTC(nowKst.getUTCFullYear(), nowKst.getUTCMonth(), nowKst.getUTCDate())) / 86400_000);
  const rel = days === 0 ? '오늘' : days === 1 ? '내일' : days === 2 ? '모레' : `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
  return `${rel} 19:00`;
}

function Thumb({ c, size = 'w-14 h-20' }: { c: WorldCandidate; size?: string }) {
  return c.thumbnailUrl ? (
    <a href={c.videoUrl} target="_blank" rel="noreferrer" className="shrink-0">
      <img src={c.thumbnailUrl} alt="" className={`${size} object-cover rounded-lg`} loading="lazy" />
    </a>
  ) : null;
}

function Queue({ queue, onChange }: { queue: WorldCandidate[]; onChange: () => void }) {
  const reorder = useMutation({ mutationFn: api.world.reorder, onSuccess: onChange });
  const cancel = useMutation({ mutationFn: (id: string) => api.world.update(id, { permitted: false }), onSuccess: onChange });
  const move = (i: number, d: -1 | 1) => {
    const ids = queue.map((c) => c.id);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    reorder.mutate(ids);
  };
  return (
    <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
      <h2 className="text-sm font-semibold text-zinc-100">📅 업로드 예약 <span className="text-zinc-500 font-normal">· 매일 19:00 하나씩 (12/7~9는 12:00 커먼즈 추가)</span></h2>
      {!queue.length ? (
        <p className="text-sm text-zinc-500 mt-3">예약된 영상이 없어요. 아래 후보에서 원작자 허락을 받고 <b className="text-zinc-300">예약</b>을 눌러주세요. 예약이 없는 날은 커먼즈 무료 영상이 올라가요.</p>
      ) : (
        <ol className="mt-3 space-y-2">
          {queue.map((c, i) => (
            <li key={c.id} className="flex items-center gap-3 bg-zinc-950/60 border border-zinc-800 rounded-lg p-2">
              <div className="w-20 shrink-0 text-center">
                <p className={`text-xs font-semibold ${i === 0 ? 'text-blue-300' : 'text-zinc-300'}`}>{c.status === 'MAKING' ? '제작 중…' : slotLabel(i)}</p>
                <p className="text-[11px] text-zinc-600">{i + 1}번째</p>
              </div>
              <Thumb c={c} size="w-10 h-14" />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-white truncate">{c.draftTitle ?? c.title}</p>
                <p className="text-xs text-zinc-500 truncate">{c.channelTitle}{c.status === 'FAILED' && c.error ? ` · ⚠️ 지난번 실패: ${c.error}` : ''}</p>
                {c.riskNote && <p className="text-xs text-amber-300 truncate">⚠️ {c.riskNote.split(' — ')[0]}</p>}
              </div>
              {c.status !== 'MAKING' && (
                <div className="flex items-center gap-1 shrink-0">
                  <button aria-label="위로" disabled={i === 0 || reorder.isPending} onClick={() => move(i, -1)}
                    className="w-7 h-7 rounded-md text-zinc-300 hover:bg-zinc-800 disabled:opacity-25">▲</button>
                  <button aria-label="아래로" disabled={i === queue.length - 1 || reorder.isPending} onClick={() => move(i, 1)}
                    className="w-7 h-7 rounded-md text-zinc-300 hover:bg-zinc-800 disabled:opacity-25">▼</button>
                  <button onClick={() => cancel.mutate(c.id)} className="ml-1 px-2 h-7 rounded-md text-xs text-zinc-400 hover:text-white hover:bg-zinc-800">예약 취소</button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function CandidateCard({ c, onChange }: { c: WorldCandidate; onChange: () => void }) {
  const [title, setTitle] = useState(c.draftTitle ?? '');
  const [script, setScript] = useState(c.draftScript ?? '');
  const [open, setOpen] = useState(false);
  const dirty = title !== (c.draftTitle ?? '') || script !== (c.draftScript ?? '');
  const save = useMutation({ mutationFn: () => api.world.update(c.id, { draftTitle: title, draftScript: script }), onSuccess: onChange });
  const reserve = useMutation({
    mutationFn: async () => {
      if (dirty) await api.world.update(c.id, { draftTitle: title, draftScript: script });
      return api.world.update(c.id, { permitted: true });
    },
    onSuccess: onChange,
  });
  const reject = useMutation({ mutationFn: () => api.world.reject(c.id), onSuccess: onChange });
  const input = 'w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-sm text-white focus:outline-none focus:border-zinc-500';
  const topic = c.keyword?.includes(': ') ? c.keyword.split(': ')[0] : null;

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-2">
      <div className="flex gap-3">
        <Thumb c={c} />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm text-white font-medium">{c.draftTitle ?? '(초안 없음)'}</p>
          <a href={c.videoUrl} target="_blank" rel="noreferrer" className="block text-xs text-zinc-500 line-clamp-1 hover:underline">원본: {c.title}</a>
          <p className="text-xs text-zinc-500">
            {c.source && <span className="mr-1.5 px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">{SOURCE_LABEL[c.source] ?? c.source}</span>}
            {topic && <span className="mr-1.5 px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">{topic}</span>}
            조회수 {fmtViews(c.views)} · <a href={c.channelUrl} target="_blank" rel="noreferrer" className="text-zinc-300 underline">{c.channelTitle}</a> ← DM
          </p>
        </div>
      </div>
      {c.riskNote && <Risk text={c.riskNote} />}
      {open && (
        <div className="space-y-2">
          <input className={input} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="제목" />
          <textarea className={`${input} h-28 resize-y`} value={script} onChange={(e) => setScript(e.target.value)} placeholder="대본" />
          {dirty && <button onClick={() => save.mutate()} className="px-3 py-1.5 rounded-lg text-xs bg-zinc-700 hover:bg-zinc-600 text-white">수정 저장</button>}
        </div>
      )}
      <div className="flex items-center gap-2">
        <button onClick={() => setOpen(!open)} className="px-2 py-1.5 rounded-lg text-xs text-zinc-300 hover:bg-zinc-800">{open ? '접기' : '✏️ 초안 보기·수정'}</button>
        <button onClick={() => reject.mutate()} className="px-2 py-1.5 rounded-lg text-xs text-zinc-500 hover:text-white hover:bg-zinc-800">제외</button>
        <button
          onClick={() => { if (confirm('원작자에게 이 영상 사용 허락을 받았나요? 예약하면 순서대로 19:00에 올라가요.')) reserve.mutate(); }}
          disabled={reserve.isPending}
          className="ml-auto px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-50">
          📅 허락받음 → 예약
        </button>
      </div>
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
  const invalidate = () => qc.invalidateQueries({ queryKey: ['world'] });
  const discover = useMutation({ mutationFn: api.world.discover, onSuccess: invalidate });

  const queue = list
    .filter((c) => c.permitted && ['PENDING', 'FAILED', 'MAKING'].includes(c.status))
    .sort((a, b) => (a.status === 'MAKING' ? -1 : b.status === 'MAKING' ? 1 : (a.permittedAt ?? '').localeCompare(b.permittedAt ?? '')));
  const candidates = list.filter((c) => !c.permitted && (c.status === 'PENDING' || c.status === 'FAILED'));
  const done = list.filter((c) => c.status === 'USED').slice(0, 5);

  return (
    <div className="mt-4 space-y-5">
      <Queue queue={queue} onChange={invalidate} />
      <Creators />

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-zinc-100">🔎 후보 <span className="text-zinc-500 font-normal">· 매일 09:00 틱톡에서 자동으로 찾아 Discord로 보내요</span></h2>
          <button onClick={() => discover.mutate()} disabled={discover.isPending}
            className="shrink-0 px-3 py-1.5 rounded-lg text-xs bg-zinc-800 hover:bg-zinc-700 text-white disabled:opacity-50">
            {discover.isPending ? '찾는 중… (3~5분)' : '새 후보 찾기'}
          </button>
        </div>
        <AddByLink onAdded={invalidate} />
        {isLoading && <p className="text-sm text-zinc-500">불러오는 중…</p>}
        {!isLoading && !candidates.length && <p className="text-sm text-zinc-500 bg-zinc-900 border border-zinc-800 rounded-xl p-5">후보가 없어요. "새 후보 찾기"를 누르거나 틱톡 링크를 넣어주세요.</p>}
        <div className="grid lg:grid-cols-2 gap-3">
          {candidates.map((c) => <CandidateCard key={`${c.id}:${c.draftTitle}:${c.draftScript}`} c={c} onChange={invalidate} />)}
        </div>
      </section>

      {done.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-zinc-100 mb-2">✅ 최근 업로드</h2>
          <ul className="space-y-1">
            {done.map((c) => (
              <li key={c.id} className="text-sm text-zinc-400">
                <a href={c.uploadUrl ?? c.videoUrl} target="_blank" rel="noreferrer" className="hover:underline">{c.draftTitle ?? c.title}</a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
