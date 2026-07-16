import { useState } from 'react';
import { useUploadList } from '../hooks/useUploads';
import { StatusBadge } from '../components/StatusBadge';

const PAGE_SIZE = 20;

export function HistoryPage() {
  const [page, setPage] = useState(0);
  const { data: uploads = [], isLoading } = useUploadList(page * PAGE_SIZE, PAGE_SIZE);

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
        <h1 className="text-xl font-bold text-white mb-1">업로드 기록</h1>
        <p className="text-sm text-zinc-500 mb-6">전체 자동 업로드 이력</p>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-800">
                {['제목', '카테고리', '상태', '생성일', '업로드일', '링크'].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-medium text-zinc-500">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {uploads.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-zinc-600 text-xs">
                    기록이 없습니다.
                  </td>
                </tr>
              ) : (
                uploads.map((u) => (
                  <tr key={u.id} className="hover:bg-zinc-800/50 transition-colors">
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
                  </tr>
                ))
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
            disabled={uploads.length < PAGE_SIZE}
            className="px-3 py-1.5 text-xs text-zinc-400 hover:text-white disabled:opacity-30 transition-colors"
          >
            다음 →
          </button>
        </div>
      </div>
    </div>
  );
}
