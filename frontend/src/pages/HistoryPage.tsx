import { useState } from 'react';
import { ChannelBadge } from '../components/ChannelBadge';
import { useUploadList, useDeleteUpload, useRetryUpload } from '../hooks/useUploads';
import { StatusBadge } from '../components/StatusBadge';
import type { Upload } from '../types/upload';

const PAGE_SIZE = 20;

const STATUS_FILTERS = [
  { label: '전체', value: '' },
  { label: '업로드 완료', value: 'PUBLISHED' },
  { label: '실패', value: 'FAILED' },
  { label: '진행 중', value: 'PROCESSING' },
];

function ErrorRow({ upload }: { upload: Upload }) {
  const [open, setOpen] = useState(false);
  if (upload.status !== 'FAILED' || !upload.errorMessage) return null;
  return (
    <tr className="bg-red-950/20">
      <td colSpan={8} className="px-4 pb-3">
        <button
          onClick={() => setOpen((v) => !v)}
          className="text-xs text-red-400 hover:text-red-300 flex items-center gap-1"
        >
          {open ? '▲' : '▼'} 실패 원인 보기
        </button>
        {open && (
          <pre className="mt-2 text-xs text-red-300 bg-red-950/40 rounded p-3 overflow-x-auto whitespace-pre-wrap break-all">
            {upload.errorMessage}
          </pre>
        )}
      </td>
    </tr>
  );
}

export function HistoryPage() {
  const [page, setPage] = useState(0);
  const [statusFilter, setStatusFilter] = useState('');
  const { data: allUploads = [], isLoading, refetch } = useUploadList(page * PAGE_SIZE, PAGE_SIZE);
  const deleteMut = useDeleteUpload();
  const retryMut = useRetryUpload();

  const uploads = statusFilter
    ? allUploads.filter((u) => u.status === statusFilter)
    : allUploads;

  const handleDelete = async (id: string, title: string) => {
    if (!confirm(`"${title || id}" 기록을 삭제할까요?`)) return;
    await deleteMut.mutateAsync(id);
  };

  const handleRetry = async (id: string) => {
    await retryMut.mutateAsync(id);
    setTimeout(() => refetch(), 1000);
  };

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-zinc-950">
        <span className="text-zinc-500 text-sm">로딩 중...</span>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-auto bg-zinc-950 p-6">
      <div className="max-w-5xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-xl font-bold text-white mb-1">업로드 기록<ChannelBadge /></h1>
            <p className="text-sm text-zinc-500">전체 자동 업로드 이력</p>
          </div>
          <div className="flex gap-2">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.value}
                onClick={() => { setStatusFilter(f.value); setPage(0); }}
                className={`px-3 py-1.5 rounded text-xs transition-colors ${
                  statusFilter === f.value
                    ? 'bg-violet-600 text-white'
                    : 'bg-zinc-800 text-zinc-400 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-800">
                {['제목', '카테고리', '상태', '생성일', '업로드일', '링크', '출처', '액션'].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-medium text-zinc-500">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {uploads.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-zinc-600 text-xs">
                    기록이 없습니다.
                  </td>
                </tr>
              ) : (
                uploads.flatMap((u) => [
                  <tr key={u.id} className={`hover:bg-zinc-800/50 transition-colors ${u.status === 'FAILED' ? 'bg-red-950/10' : ''}`}>
                    <td className="px-4 py-3 text-white max-w-xs">
                      <p className="line-clamp-1">{u.title || '—'}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs text-zinc-400 bg-zinc-800 rounded px-2 py-0.5">
                        {u.category || '—'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={u.status} />
                    </td>
                    <td className="px-4 py-3 text-zinc-500 text-xs whitespace-nowrap">
                      {new Date(u.createdAt).toLocaleDateString('ko-KR')}
                    </td>
                    <td className="px-4 py-3 text-zinc-500 text-xs whitespace-nowrap">
                      {u.uploadedAt ? new Date(u.uploadedAt).toLocaleDateString('ko-KR') : '—'}
                    </td>
                    <td className="px-4 py-3">
                      {u.youtubeUrl ? (
                        <a
                          href={u.youtubeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-red-400 hover:text-red-300 text-xs transition-colors"
                        >
                          보기 →
                        </a>
                      ) : (
                        <span className="text-zinc-700 text-xs">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {u.sourceUrl ? (
                        <a
                          href={u.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sky-400 hover:text-sky-300 text-xs transition-colors"
                          title={u.sourceUrl}
                        >
                          원글 →
                        </a>
                      ) : (
                        <span className="text-zinc-700 text-xs">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {u.status === 'FAILED' && (
                          <button
                            onClick={() => handleRetry(u.id)}
                            disabled={retryMut.isPending}
                            className="text-xs px-2 py-1 rounded bg-violet-700 hover:bg-violet-600 text-white disabled:opacity-40 transition-colors"
                          >
                            {retryMut.isPending ? '...' : '재시도'}
                          </button>
                        )}
                        <button
                          onClick={() => handleDelete(u.id, u.title)}
                          disabled={deleteMut.isPending}
                          className="text-xs px-2 py-1 rounded bg-zinc-800 hover:bg-red-900 text-zinc-400 hover:text-red-300 disabled:opacity-40 transition-colors"
                        >
                          삭제
                        </button>
                      </div>
                    </td>
                  </tr>,
                  <ErrorRow key={`${u.id}-err`} upload={u} />,
                ])
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between mt-4">
          <button
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            disabled={page === 0}
            className="px-3 py-1.5 text-xs text-zinc-400 hover:text-white disabled:opacity-30 transition-colors"
          >
            ← 이전
          </button>
          <span className="text-xs text-zinc-600">{page + 1} 페이지</span>
          <button
            onClick={() => setPage((p) => p + 1)}
            disabled={allUploads.length < PAGE_SIZE}
            className="px-3 py-1.5 text-xs text-zinc-400 hover:text-white disabled:opacity-30 transition-colors"
          >
            다음 →
          </button>
        </div>
      </div>
    </div>
  );
}
