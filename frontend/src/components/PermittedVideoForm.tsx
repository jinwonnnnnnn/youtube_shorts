import { useState } from 'react';
import { api } from '../lib/api';

// 어라운드월드: 원작자에게 사용 허락을 받은 영상 URL 등록 → 서버가 받아서 장면을 보고 대본·더빙·자막 → 업로드
export function PermittedVideoForm() {
  const [url, setUrl] = useState('');
  const [credit, setCredit] = useState('');
  const [note, setNote] = useState('');
  const [permission, setPermission] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string; link?: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!permission || busy) return;
    setBusy(true);
    setResult(null);
    try {
      const r = await api.world.fromUrl({ url: url.trim(), credit: credit.trim(), note: note.trim() || undefined, permission });
      setResult(r.success ? { ok: true, text: '업로드 완료', link: r.url } : { ok: false, text: r.error ?? '실패' });
      if (r.success) { setUrl(''); setNote(''); setPermission(false); }
    } catch (err) {
      setResult({ ok: false, text: err instanceof Error ? err.message : '요청 실패' });
    } finally {
      setBusy(false);
    }
  };

  const input = 'w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-zinc-500';
  return (
    <form onSubmit={submit} className="mt-4 bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-zinc-200">🎬 허락받은 영상으로 만들기</h2>
        <p className="text-xs text-zinc-500 mt-1">원작자에게 사용 허락을 받은 영상 링크(유튜브·틱톡·인스타 등)를 넣으면, 장면을 보고 한국어 대본·더빙·자막을 입혀 어라운드월드에 올려요. 설명란에 원작자를 표기해요.</p>
      </div>
      <label className="block">
        <span className="text-xs text-zinc-400">영상 링크</span>
        <input className={input} type="url" required value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.tiktok.com/@.../video/..." />
      </label>
      <label className="block">
        <span className="text-xs text-zinc-400">원작자 (채널명·계정)</span>
        <input className={input} required value={credit} onChange={(e) => setCredit(e.target.value)} placeholder="@creator_name" />
      </label>
      <label className="block">
        <span className="text-xs text-zinc-400">메모 (선택 — 영상 내용 힌트)</span>
        <input className={input} value={note} onChange={(e) => setNote(e.target.value)} placeholder="예: 중국 전통 방식으로 누에고치에서 실 뽑는 장면" />
      </label>
      <label className="flex items-center gap-2 text-sm text-zinc-300">
        <input type="checkbox" checked={permission} onChange={(e) => setPermission(e.target.checked)} />
        원작자에게 이 영상 사용 허락을 받았어요
      </label>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={!permission || busy}
          className={`px-4 py-2 rounded-lg text-sm font-medium ${!permission || busy ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-500 text-white'}`}>
          {busy ? '제작 중… (2~4분)' : '만들어서 업로드'}
        </button>
        {result && (
          <span className={`text-sm ${result.ok ? 'text-green-400' : 'text-red-400'}`}>
            {result.text}{result.link && <> — <a className="underline" href={result.link} target="_blank" rel="noreferrer">보기</a></>}
          </span>
        )}
      </div>
    </form>
  );
}
