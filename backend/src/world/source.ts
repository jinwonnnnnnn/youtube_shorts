// 어라운드월드 영상 출처 판별 + 유튜브 재업로드 위험 판정 — 순수 함수 (source.spec.ts)
// 12/05: 유튜브에 이미 있는 영상을 더빙해 올리면 재업로드로 판정돼 노출 0 → 유튜브에 없는 곳(틱톡·인스타·더우인) 원본 사용

export type SourceKind = 'tiktok' | 'instagram' | 'douyin' | 'youtube' | 'other';

export function sourceOf(url: string): SourceKind {
  let host = '';
  try { host = new URL(url).hostname.toLowerCase(); } catch { return 'other'; }
  if (/(^|\.)tiktok\.com$/.test(host)) return 'tiktok';
  if (/(^|\.)instagram\.com$/.test(host)) return 'instagram';
  if (/(^|\.)(douyin\.com|iesdouyin\.com)$/.test(host)) return 'douyin';
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(host)) return 'youtube';
  return 'other';
}

const norm = (s: string) => s.toLowerCase().replace(/#\S+/g, '').replace(/[^\p{L}\p{N}]+/gu, '');

// 같은 영상이 유튜브에 이미 있는지 — 검색 결과에 같은 크리에이터 채널이 있거나 제목이 거의 같으면 위험
export function youtubeDuplicate(
  original: { title: string; uploader: string },
  results: { title: string; channelTitle: string; url: string }[],
  titleSim: (a: string, b: string) => number,
): { title: string; channelTitle: string; url: string; reason: string } | null {
  const up = norm(original.uploader);
  const t = original.title.replace(/#\S+/g, '').trim();
  for (const r of results) {
    const ch = norm(r.channelTitle);
    if (up.length >= 3 && ch && (ch.includes(up) || up.includes(ch))) return { ...r, reason: '같은 크리에이터가 유튜브에도 올림' };
    if (t.length >= 8 && titleSim(t, r.title.replace(/#\S+/g, '').trim()) >= 0.6) return { ...r, reason: '제목이 거의 같은 영상이 유튜브에 있음' };
  }
  return null;
}
