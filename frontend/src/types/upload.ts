export type UploadStatus =
  | 'PENDING'
  | 'SCRIPT_GENERATED'
  | 'AUDIO_GENERATED'
  | 'VIDEO_ASSEMBLED'
  | 'UPLOADING'
  | 'PUBLISHED'
  | 'FAILED'
  | 'DELETED';

export interface Upload {
  id: string;
  title: string;
  description: string;
  script: string;
  category: string;
  tags: string[];
  status: UploadStatus;
  youtubeId: string | null;
  youtubeUrl: string | null;
  videoPath: string | null;
  audioPath: string | null;
  errorMessage: string | null;
  sourceUrl: string | null;
  scheduledAt: string;
  uploadedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UploadStats {
  total: number;
  published: number;
  failed: number;
  successRate: number;
}
