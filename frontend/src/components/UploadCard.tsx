import { motion } from 'framer-motion';
import type { Upload } from '../types/upload';
import { StatusBadge } from './StatusBadge';

interface Props {
  upload: Upload;
}

export function UploadCard({ upload }: Props) {
  const date = new Date(upload.createdAt).toLocaleDateString('ko-KR', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 hover:border-zinc-600 transition-colors"
    >
      <div className="flex items-start justify-between gap-3 mb-2">
        <p className="text-sm font-medium text-white line-clamp-2 flex-1">
          {upload.title || '생성 중...'}
        </p>
        <StatusBadge status={upload.status} />
      </div>

      <div className="flex items-center gap-3 text-xs text-zinc-500">
        <span className="bg-zinc-800 rounded px-2 py-0.5">{upload.category || '—'}</span>
        <span>{date}</span>
      </div>

      {upload.youtubeUrl && (
        <a
          href={upload.youtubeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 flex items-center gap-1.5 text-xs text-red-400 hover:text-red-300 transition-colors"
        >
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
            <path d="M19.615 3.184c-3.604-.246-11.631-.245-15.23 0-3.897.266-4.356 2.62-4.385 8.816.029 6.185.484 8.549 4.385 8.816 3.6.245 11.626.246 15.23 0 3.897-.266 4.356-2.62 4.385-8.816-.029-6.185-.484-8.549-4.385-8.816zm-10.615 12.816v-8l8 3.993-8 4.007z" />
          </svg>
          YouTube에서 보기
        </a>
      )}

      {upload.errorMessage && (
        <p className="mt-2 text-xs text-red-400 bg-red-950/30 rounded px-2 py-1 line-clamp-2">
          {upload.errorMessage}
        </p>
      )}
    </motion.div>
  );
}
