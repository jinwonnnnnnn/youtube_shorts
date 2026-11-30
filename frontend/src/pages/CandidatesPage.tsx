import { useState } from 'react';
import { ChannelBadge } from '../components/ChannelBadge';
import { PermittedVideoForm } from '../components/PermittedVideoForm';
import { useChannelStore } from '../stores/channelStore';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { StoryCandidate, CandidateStatus } from '../types/candidate';

const STATUS_META: Record<CandidateStatus, { label: string; cls: string }> = {
  PENDING:  { label: '대기', cls: 'bg-amber-900/40 text-amber-300' },
  APPROVED: { label: '승인됨 (업로드 예정)', cls: 'bg-green-900/40 text-green-300' },
  REJECTED: { label: '거절', cls: 'bg-zinc-800 text-zinc-500' },
  USED:     { label: '업로드 완료', cls: 'bg-sky-900/40 text-sky-300' },
};

export function CandidatesPage() {
  const qc = useQueryClient();
  const channel = useChannelStore((s) => s.channel);
  const [filter, setFilter] = useState<CandidateStatus | ''>('');
  const { data: candidates = [], isLoading } = useQuery({
    queryKey: ['candidates', filter],
    queryFn: () => api.candidates.list(filter || undefined),
    refetchInterval: 30_000,
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['candidates'] });
  const genMut = useMutation({ mutationFn: () => api.candidates.generate(7), onSuccess: invalidate });
  const approveMut = useMutation({ mutationFn: (id: string) => api.candidates.approve(id), onSuccess: invalidate });
  const rejectMut = useMutation({ mutationFn: (id: string) => api.candidates.reject(id), onSuccess: invalidate });
  const clearMut = useMutation({ mutationFn: () => api.candidates.clear(), onSuccess: invalidate });

  const approvedCount = candidates.filter((c) => c.status === 'APPROVED' || c.status === 'PENDING').length;
  const rejectedCount = candidates.filter((c) => c.status === 'REJECTED').length;

  if (channel === 'world') {
    return (
      <div className="flex-1 overflow-auto bg-zinc-950 p-6">
        <div className="max-w-4xl mx-auto">
          <h1 className="text-xl font-bold text-white mb-1">콘텐츠 승인<ChannelBadge /></h1>
          <p className="mt-4 text-sm text-zinc-400 bg-zinc-900 border border-zinc-800 rounded-xl p-5">
            어라운드월드는 매일 19:00 KST에 위키미디어 커먼즈의 무료 실제 영상을 골라 자동 업로드해요. 아래에서 허락받은 영상을 직접 등록할 수도 있어요.
          </p>
          <PermittedVideoForm />
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-auto bg-zinc-950 p-6">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between mb-2">
          <div>
            <h1 className="text-xl font-bold text-white mb-1">콘텐츠 승인<ChannelBadge /></h1>
            <p className="text-sm text-zinc-500">
              후보는 <b className="text-green-400">기본 승인</b> 상태입니다. <b className="text-red-400">거절</b>하지 않으면 매일 17시에 자동 업로드됩니다.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => { if (confirm('업로드 안 된 후보를 모두 삭제할까요?')) clearMut.mutate(); }}
              disabled={clearMut.isPending}
              className="px-3 py-2 rounded-lg text-sm bg-zinc-800 hover:bg-red-900 text-zinc-400 hover:text-red-300 disabled:opacity-40 transition-colors"
            >
              {clearMut.isPending ? '비우는 중...' : '🗑 전체 비우기'}
            </button>
            <button
              onClick={() => genMut.mutate()}
              disabled={genMut.isPending}
              className="px-4 py-2 rounded-lg text-sm bg-violet-600 hover:bg-violet-500 text-white disabled:opacity-40 transition-colors"
            >
              {genMut.isPending ? '뽑는 중...' : '＋ 새 후보 뽑기'}
            </button>
          </div>
        </div>

        <div className="flex gap-3 text-xs text-zinc-500 mb-4">
          <span>업로드 예정 <b className="text-green-400">{approvedCount}</b></span>
          <span>거절 <b className="text-red-400">{rejectedCount}</b></span>
        </div>

        <div className="flex gap-2 mb-5">
          {([['', '전체'], ['PENDING', '대기'], ['APPROVED', '승인'], ['USED', '완료'], ['REJECTED', '거절']] as const).map(
            ([v, label]) => (
              <button
                key={v}
                onClick={() => setFilter(v as CandidateStatus | '')}
                className={`px-3 py-1.5 rounded text-xs transition-colors ${
                  filter === v ? 'bg-violet-600 text-white' : 'bg-zinc-800 text-zinc-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ),
          )}
        </div>

        {isLoading ? (
          <p className="text-zinc-500 text-sm text-center py-12">로딩 중...</p>
        ) : candidates.length === 0 ? (
          <div className="text-center py-16 text-zinc-600">
            <p className="text-sm mb-3">아직 후보가 없습니다.</p>
            <button
              onClick={() => genMut.mutate()}
              disabled={genMut.isPending}
              className="px-4 py-2 rounded-lg text-sm bg-violet-600 hover:bg-violet-500 text-white disabled:opacity-40"
            >
              {genMut.isPending ? '뽑는 중...' : '지금 후보 뽑기'}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {candidates.map((c) => (
              <CandidateCard
                key={c.id}
                candidate={c}
                onApprove={() => approveMut.mutate(c.id)}
                onReject={() => rejectMut.mutate(c.id)}
                busy={approveMut.isPending || rejectMut.isPending}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function CandidateCard({
  candidate: c,
  onApprove,
  onReject,
  busy,
}: {
  candidate: StoryCandidate;
  onApprove: () => void;
  onReject: () => void;
  busy: boolean;
}) {
  const [open, setOpen] = useState(false);
  const meta = STATUS_META[c.status];

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 mb-1">
            <span className={`text-xs px-2 py-0.5 rounded ${meta.cls}`}>{meta.label}</span>
            {c.source && <span className="text-xs text-zinc-600">{c.source}</span>}
          </div>
          <h3 className="text-white font-medium">{c.title}</h3>
          <p className="text-sm text-zinc-400 mt-1">{c.summary}</p>
          <div className="flex items-center gap-3 mt-2">
            <button onClick={() => setOpen((v) => !v)} className="text-xs text-zinc-500 hover:text-zinc-300">
              {open ? '▲ 원문 접기' : '▼ 원문 보기'}
            </button>
            {c.sourceUrl && (
              <a href={c.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-sky-400 hover:text-sky-300">
                원글 →
              </a>
            )}
          </div>
          {open && (
            <pre className="mt-2 text-xs text-zinc-400 bg-zinc-950 rounded p-3 whitespace-pre-wrap break-words max-h-60 overflow-auto">
              {c.storyText}
            </pre>
          )}
        </div>
        <div className="flex flex-col gap-2 shrink-0">
          {/* 승인됨(기본) → 거절 버튼만, 거절됨 → 승인(복구) 버튼만 */}
          {(c.status === 'APPROVED' || c.status === 'PENDING') && (
            <button
              onClick={onReject}
              disabled={busy}
              className="px-4 py-1.5 rounded-lg text-sm bg-zinc-800 hover:bg-red-900 text-zinc-300 hover:text-red-300 disabled:opacity-40 transition-colors"
            >
              👎 거절
            </button>
          )}
          {c.status === 'REJECTED' && (
            <button
              onClick={onApprove}
              disabled={busy}
              className="px-4 py-1.5 rounded-lg text-sm bg-green-700 hover:bg-green-600 text-white disabled:opacity-40 transition-colors"
            >
              ↩ 승인 복구
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
