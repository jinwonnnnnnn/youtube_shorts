// 저조 영상 정리 판단 — 순수 함수 (YouTube·DB 호출 없음 → cleanup-plan.spec.ts로 단위 테스트)
// 실제 삭제는 scheduler.service.ts의 cleanupLowPerformingVideos가 이 계획대로 실행한다.

export interface CleanupVideo {
  id: string;
  youtubeId: string;
  title: string;
  category: string;
  uploadedAt: Date | string;
}

export interface CleanupOptions {
  minViews: number;
  keepPerCategory: number;
  minAgeDays: number;
}

export type CleanupAction = 'delete' | 'keep-top' | 'keep-performing' | 'skip-new' | 'skip-no-stats';

export interface CleanupDecision {
  video: CleanupVideo;
  action: CleanupAction;
  views: number;
  ageDays: number;
}

// statsMap에 없는 영상 = YouTube에서 조회 안 됨(이미 삭제/비공개) → 판단 불가, 절대 삭제하지 않음
// statsMap이 통째로 비었으면 통계 조회 장애로 보고 예외 → 전 영상이 0뷰로 보여 전부 삭제되는 사고 방지
export function planCleanup(
  videos: CleanupVideo[],
  statsMap: Record<string, { views: number }>,
  opts: CleanupOptions,
  now: number = Date.now(),
): CleanupDecision[] {
  if (videos.length === 0) return [];
  if (Object.keys(statsMap).length === 0) {
    throw new Error(`YouTube 통계 0건 (게시 영상 ${videos.length}개) — 안전을 위해 정리 중단`);
  }

  const byCat = new Map<string, CleanupVideo[]>();
  for (const v of videos) {
    const cat = v.category || '__unknown__';
    if (!byCat.has(cat)) byCat.set(cat, []);
    byCat.get(cat)!.push(v);
  }

  const out: CleanupDecision[] = [];
  for (const list of byCat.values()) {
    const sorted = [...list].sort((a, b) => (statsMap[b.youtubeId]?.views ?? 0) - (statsMap[a.youtubeId]?.views ?? 0));
    sorted.forEach((video, idx) => {
      const stat = statsMap[video.youtubeId];
      const views = stat?.views ?? 0;
      const ageDays = Math.round((now - new Date(video.uploadedAt).getTime()) / 86400000);
      let action: CleanupAction;
      if (!stat) action = 'skip-no-stats';
      else if (idx < opts.keepPerCategory) action = 'keep-top';
      else if (ageDays < opts.minAgeDays) action = 'skip-new';
      else if (views >= opts.minViews) action = 'keep-performing';
      else action = 'delete';
      out.push({ video, action, views, ageDays });
    });
  }
  return out;
}
