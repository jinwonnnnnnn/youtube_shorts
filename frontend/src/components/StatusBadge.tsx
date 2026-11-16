import type { UploadStatus } from '../types/upload';

const CONFIG: Record<UploadStatus, { label: string; className: string }> = {
  PENDING:          { label: '대기 중',      className: 'bg-zinc-700 text-zinc-300' },
  SCRIPT_GENERATED: { label: '스크립트 완료', className: 'bg-purple-900 text-purple-300' },
  AUDIO_GENERATED:  { label: '음성 완료',    className: 'bg-blue-900 text-blue-300' },
  VIDEO_ASSEMBLED:  { label: '영상 완료',    className: 'bg-yellow-900 text-yellow-300' },
  UPLOADING:        { label: '업로드 중',    className: 'bg-orange-900 text-orange-300 animate-pulse' },
  PUBLISHED:        { label: '게시 완료',    className: 'bg-green-900 text-green-300' },
  FAILED:           { label: '실패',         className: 'bg-red-900 text-red-300' },
  DELETED:          { label: '삭제됨(저조)', className: 'bg-zinc-800 text-zinc-500 line-through' },
};

interface Props {
  status: UploadStatus;
}

export function StatusBadge({ status }: Props) {
  const { label, className } = CONFIG[status] ?? { label: status, className: 'bg-zinc-700 text-zinc-300' };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${className}`}>
      {label}
    </span>
  );
}
