// 위키미디어 커먼즈 영상 후보 — 순수 함수 (commons.spec.ts로 테스트)
// 12/01 사용자 피드백: Pexels 스톡은 주제와 무관한 영상 → "실제 그 장면" 영상을 먼저 고르고 대본을 그 영상에 맞춰 씀
// 라이선스: 재사용·수정·상업적 이용 가능 + 동일조건(SA) 의무 없음 (CC0 / 퍼블릭 도메인 / CC BY). CC BY만 설명란 출처 표기

export interface CommonsClip {
  title: string;        // 파일명 (File: 제외)
  pageUrl: string;      // 커먼즈 파일 페이지 (출처 표기용)
  url: string;          // 원본 영상 URL
  thumbUrl: string;     // 포스터 프레임 (선별용)
  description: string;  // 파일 설명 (HTML 제거, 300자)
  artist: string;       // 저작자 (HTML 제거)
  license: string;      // 예: CC BY 4.0 / CC0 / Public domain
  duration: number;     // 초
  width: number;
  height: number;
}

const stripHtml = (s: unknown) =>
  String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

// CC BY-SA(동일조건)·ND(변경금지)·NC(비영리)는 제외 — 쇼츠는 편집·수익화되는 2차 저작물
export function isReusableLicense(lic: string): boolean {
  const l = lic.trim();
  if (/(^|[\s-])(SA|ND|NC)\b/i.test(l)) return false;
  return /^CC0\b/i.test(l) || /^CC BY\b/i.test(l) || /public domain|^PD\b/i.test(l);
}

// 출처 표기가 필요 없는 라이선스 — 12/02 사용자 요청: 표기가 필요한 것(CC BY)만 설명란에 출처, 나머지는 아무것도 안 남김
export function isAttributionFree(lic: string): boolean {
  const l = lic.trim();
  return /^CC0\b/i.test(l) || /public domain|^PD\b/i.test(l);
}

// 영상으로 쓸 만한지: 길이 15~240초, 가로 640 이상 (너무 짧으면 반복이 티 남, 너무 길면 강의·회의 영상일 확률↑)
export function isUsableClip(c: Pick<CommonsClip, 'duration' | 'width' | 'title'>): boolean {
  if (c.duration < 15 || c.duration > 240) return false;
  if (c.width < 640) return false;
  // 강의·인터뷰·발표·논문 부록 영상 제외 (화면이 사람 얼굴·슬라이드)
  if (/lecture|interview|q&a|presentation|conference|press kit|speech|webinar|supplementary|movie s\d|video s\d/i.test(c.title)) return false;
  return true;
}

// MediaWiki API (generator=search, prop=imageinfo) 응답 → 사용 가능한 클립 목록
export function parseCommonsSearch(json: unknown): CommonsClip[] {
  const pages = (json as { query?: { pages?: Record<string, unknown> } })?.query?.pages ?? {};
  const out: CommonsClip[] = [];
  for (const p of Object.values(pages) as { title?: string; imageinfo?: Record<string, any>[] }[]) {
    const ii = p.imageinfo?.[0];
    if (!ii || !p.title) continue;
    const meta = ii.extmetadata ?? {};
    const clip: CommonsClip = {
      title: p.title.replace(/^File:/, ''),
      pageUrl: String(ii.descriptionurl ?? ''),
      url: String(ii.url ?? '').split('?')[0], // API가 utm 쿼리를 붙여줌 → 트랜스코드 경로 계산·중복 비교용으로 제거
      thumbUrl: String(ii.thumburl ?? ''),
      description: stripHtml(meta.ImageDescription?.value).slice(0, 300),
      artist: stripHtml(meta.Artist?.value).slice(0, 80) || 'Unknown',
      license: stripHtml(meta.LicenseShortName?.value),
      duration: Math.round(Number(ii.duration ?? 0)),
      width: Number(ii.width ?? 0),
      height: Number(ii.height ?? 0),
    };
    if (!clip.url || !clip.license) continue;
    if (!isReusableLicense(clip.license) || !isUsableClip(clip)) continue;
    out.push(clip);
  }
  return out;
}

export function commonsSearchUrl(query: string, limit = 15): string {
  const params = new URLSearchParams({
    action: 'query', format: 'json', generator: 'search', gsrnamespace: '6', gsrlimit: String(limit),
    gsrsearch: `${query} filetype:video`, prop: 'imageinfo',
    iiprop: 'url|size|extmetadata', iiurlwidth: '480',
    iiextmetadatafilter: 'LicenseShortName|Artist|ImageDescription',
  });
  return `https://commons.wikimedia.org/w/api.php?${params}`;
}

// 설명란 출처 표기 — CC BY만 (의무: 저작자·라이선스·출처 링크), CC0·퍼블릭 도메인은 빈 문자열
export function creditFor(c: CommonsClip): string {
  return isAttributionFree(c.license) ? '' : creditLine(c);
}

export function creditLine(c: CommonsClip): string {
  return `🎞 영상 출처: "${c.title}" — ${c.artist} / ${c.license} / Wikimedia Commons\n${c.pageUrl}`;
}
