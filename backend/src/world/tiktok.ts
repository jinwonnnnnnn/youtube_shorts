// 틱톡 링크 파싱 — 순수 함수 (tiktok.spec.ts)
// 검색 결과(Brave)에서 영상 링크만 골라 크리에이터 핸들·영상 ID 추출 (태그·discover 페이지는 제외)
export function parseTikTokVideoUrl(url: string): { handle: string; videoId: string; url: string } | null {
  const m = url.match(/^https?:\/\/(?:www\.|m\.)?tiktok\.com\/@([A-Za-z0-9._]+)\/video\/(\d{8,})/);
  if (!m) return null;
  return { handle: m[1].toLowerCase(), videoId: m[2], url: `https://www.tiktok.com/@${m[1]}/video/${m[2]}` };
}

// 언론·방송·브랜드 계정 — 원작 허락이 어렵고 유튜브에도 올림
// AI 생성 영상 계정도 제외 (실제 장면이 아님 — 12/05 viralaiscenes)
export const MEDIA_HANDLE = /(^|[._])ai([._]|$)|aiscene|aivideo|aiart|news|tv$|^tv|times|post|daily|yahoo|bbc|cnn|abc|nbc|cbs|fox|nypost|ladbible|unilad|dailymail|insider|natgeo|nationalgeographic|discovery|smithsonian|viralhog|jukin|newsflare|storyful/i;
