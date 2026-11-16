-- 저조 영상 정리 시 행을 지우지 않고 DELETED로 표시 (중복 소재 방지 기록 유지)
ALTER TYPE "UploadStatus" ADD VALUE 'DELETED';
