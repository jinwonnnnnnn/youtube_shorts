import { Injectable, Logger } from '@nestjs/common';
import * as https from 'https';
import * as http from 'http';
import * as zlib from 'zlib';

// ─── 웃긴썰 시드 풀 (에펨코리아/DC인사이드/보배드림/루리웹 스타일) ─────────────
const FUNNY_SEED_POOL: string[] = [
  // 직장/사무실
  '팀장이 회식 장소 자기가 정하고 당일 배탈 났다며 안 오고 영수증은 본인 이름으로 끊으라고 함',
  '퇴근 5분 전 갑자기 야근 걸어서 친구들이랑 예약한 고기집 취소함',
  '점심 혼자 먹으러 나갔다가 사장님이랑 마트 계산대에서 딱 마주침',
  '재택근무 중 화상회의 배경 세팅하다가 고양이가 노트북 꺼버림',
  '업무 단톡에 "ㄷㄷㄷ" 잘못 보냈다가 임원한테 불려간 썰',
  '인턴 첫날 복사기 용지 꽉꽉 채워넣었다가 잼 내서 기술자 부름',
  '부서 회식인데 대리님이 저한테만 조용히 "넌 빠져도 돼" 했는데 그게 더 섭섭함',
  '팀장 보고서 실수로 빈 파일 보냈는데 팀장이 "잘 받았습니다" 하고 아무말도 없음',
  // 알바
  '편의점 알바 중에 아저씨가 ATM 앞에서 30분 동안 통화하다 "은행 직원 없냐" 하심',
  '카페 알바 첫날 아이스 아메리카노 뜨겁게 해달라고 하는 손님 등장',
  '치킨집 알바인데 "닭 없는 치킨 있어요?" 진짜로 물어보심',
  '마트 계산대인데 만원짜리 내셨다가 "만원 더 있냐" 환불 요청하심',
  '배달대행 알바하다 주소 잘못 입력해서 30분 헤맸는데 알고 보니 바로 옆 건물',
  '음식점 알바 중에 "이거 맵지 않은 거 맞죠?" 물어봐서 "네" 했는데 제일 매운 메뉴',
  // 대중교통/길거리
  '지하철에서 이어폰 꽂고 노래 소리 내서 따라 부르는 옆 사람 때문에 나도 모르게 같이 따라 부름',
  '버스에서 졸다가 종점에서 기사님한테 깨어남',
  '지하철 타고 방향 반대인 거 5정거장 지나서 앎',
  '에스컬레이터 올라가다 내려가는 거 탄 거 중간에 눈치챔',
  '지하철 좌석에 앉았는데 알고 보니 임산부 배려석',
  '버스 정류장 잘못 내렸는데 내린 자리가 버스 차고지',
  // 소개팅/인간관계
  '소개팅 상대방이 전 여자친구 얘기를 1시간 동안 함',
  '소개팅 장소 기다리는데 상대방이 "지금 도착했어요" 하고 10분 뒤에 나타남',
  '친구 부탁으로 소개팅 나갔는데 알고 보니 친구 전 남친',
  '소개팅 나가서 음식 기다리는 동안 상대방이 유튜브 틀어서 봄',
  // 중고거래
  '당근에서 팔았는데 구매자가 "이거 색깔 좀 다른데요" — 사진이랑 똑같음',
  '중고나라 택배 박스가 물건보다 테이프가 3배임',
  '당근 번개 DM에 "직접 가져다 주실 수 있어요?" — 왕복 2시간 거리',
  '번개장터 흥정글에 "에누리 안 됩니다" 써놨는데 100원이라도 깎아달라고 함',
  // 가족
  '부모님 스마트폰 설정 바꿔드리다가 3시간째',
  '엄마 카톡 프로필 도와드렸는데 결국 인터넷 검색 사진으로 올리심',
  '할머니 유튜브 자동재생 끄는 법 10번 알려드렸는데 11번째에 "이거 왜 또 이래"',
  '아버지가 "이거 문자 어디서 보냐"고 카카오톡에 문자 보내심',
  // 음식
  '라면 끓이다 물 양 잘못 잡아서 죽이 됨',
  '배달 주문하고 기다렸는데 주소 잘못 입력해서 다른 집 사람이 먹음',
  '편의점 도시락 전자레인지 뚜껑 안 열고 3분 돌림',
  '컵라면에 뜨거운 물 아닌 미지근한 물 부었는데 그냥 기다림',
  // 기타
  '병원에서 이름 불러서 갔더니 동명이인',
  '헬스장에서 거울 보며 폼 잡다가 뒤에 아는 사람 있었음',
  '카페에서 공부 중 옆 테이블 소개팅 대화가 너무 잘 들림',
  '아파트 택배 가지러 갔는데 다른 호수 택배 들고 옴',
  '층간소음 항의 쪽지 붙였는데 다른 층에서 감사하다고 답장 옴',
];

// ─── 이거누구잘못임? 시드 풀 (네이트판/DC연애갤/에펨코리아 연애글 스타일) ─────
const JUDGMENT_SEED_POOL: string[] = [
  // 데이트 비용
  '사귄 지 1년인데 여자친구가 갑자기 데이트 비용 반반하자고 함. 항상 내가 냈는데 이게 맞는 건지',
  '남자친구 연봉이 나보다 낮아서 내가 자주 내는데 남자친구 친구들이 그게 뭐냐고 뭐라 함',
  '첫 소개팅에서 여자가 먼저 카드 내밀었는데 남자가 그냥 "고마워요" 하고 나온 거',
  '남자친구 생일 선물 5만원짜리 사줬는데 내가 전달에 20만원짜리 사줬음',
  '데이트할 때마다 밥은 남자가 내고 카페는 여자가 내기로 했는데 여자가 매번 스벅 감',
  '더치페이로 합의했는데 남자친구가 본인 더 비싼 거 시켜놓고 반반 요구함',
  '기념일 레스토랑 예약했는데 여자친구가 "나 카드 없어서" 하면서 결국 내가 다 냄',
  '커플인데 여행 경비 반반 냈는데 여자친구 친구들한테 남자가 다 냈다고 말함',
  // 연락 패턴
  '여자친구가 친구들이랑 있으면 연락 아예 안 하는데 서운하다고 하면 집착한다고 함',
  '남자친구가 연락 텀이 너무 길어서 따졌더니 "나 원래 연락 잘 못 해" 라고 함. 연락 잘 되던 사람이었음',
  '자기 전 굿나잇 연락 안 보내는 게 습관인데 여자친구가 매일 보내달라고 함',
  '읽씹 4시간 하고 나서 "바빠서" 라는데 인스타 스토리는 올렸음',
  '남자친구가 게임할 때 연락 안 된다는 거 알았는데 새벽 2시까지 연락 두절인 건 좀',
  '여자친구가 대화 중 갑자기 답장을 끊는 습관이 있는데 기다리다 먼저 연락하면 "왜 재촉해"라고 함',
  // 이성친구 갈등
  '남자친구 이성친구가 새벽 2시에 카톡 "자?" 보내는데 "그냥 친구"라고 함',
  '여자친구가 전 남자친구랑 아직 연락한다는 거 뒤늦게 알게 됨. 숨겼던 것도 기분 나쁨',
  '남자친구 여사친 둘이 영화 보러 가는데 왜 미리 말 안 했냐고 했더니 의심쟁이 소리 들음',
  '친구라는 이성이 여자친구 생일에 꽃 보내줌. 남자친구인 나는 몰랐음',
  '사귀기 전부터 알던 이성친구인데 사귀고 나서 만남을 줄여달라고 하면 내가 잘못한 건가',
  // 약속/우선순위
  '여자친구 생일에 친구 결혼식이 잡혔는데 하루 전으로 기념일 당기자고 했더니 화냄',
  '게임 레이드 있는 날 여자친구가 갑자기 만나자고 연락 옴. 레이드 먼저 한다고 했더니 싸움',
  '약속 당일 갑자기 컨디션 안 좋다고 취소. 한 달에 세 번째. 이거누구잘못임',
  '남자친구가 친구들 모임 생기면 항상 나한테 사후 통보함. 미리 물어봐줬으면 하는데 잔소리 듣기 싫어서 말 못 함',
  '여자친구 가족 행사 있는 날 오래 계획한 여행이 잡혀서 여행을 미루자고 했더니 화냄',
  // SNS/사생활
  '사귀는데 여자친구가 SNS에 커플 사진 올리기 싫어함. 부끄럽냐고 했더니 싸움남',
  '남자친구 인스타 팔로워 중에 모르는 여자가 매번 좋아요 누름. 물어봤다가 의심쟁이 소리 들음',
  '여자친구 스토리에 항상 친구들 얼굴 올리는데 내 얼굴은 한 번도 안 올림',
  '남자친구가 DM 다 비공개로 해놔서 누가 연락하는지 모름. 물어보면 왜 보냐고 함',
  '여자친구 스토리 친한 친구 공개 설정에 내가 없는 거 발견함',
  // 기념일/선물
  '기념일 까먹은 남자친구한테 화냈더니 "그게 뭐가 중요하냐"고 함',
  '남자친구가 꽃 한 번도 안 사준다고 했더니 "꽃이 왜 필요하냐 낭비"라고 함',
  '크리스마스 선물 내가 30만원짜리 줬는데 남자친구가 10만원짜리 줌. 금액 얘기하면 속물이 되는 건가',
  '여자친구가 생일 선물 "사고 싶은 거 없어"라고 해서 안 샀더니 삐짐',
  // 썸/고백/관계 정의
  '썸 3개월인데 고백했더니 "좋은 친구로 있고 싶어"라고 함. 그 이후에도 둘이 자주 만나자고 함',
  '소개팅 나가서 밥 잘 먹고 헤어졌는데 일주일째 연락 없음. 내가 먼저 연락하면 이상한 건가',
  '남자친구 있는데 남자 선배가 고백해서 거절했는데 남자친구가 왜 거절 과정을 자세히 얘기하냐고 화냄',
  '사귀는 사람 없다고 했는데 여자친구 생긴 거 SNS로 알게 됨. 굳이 말 안 해도 되는 건가',
  // 가족/주변 관계
  '남자친구 엄마가 저 명절에 오라고 하는데 사귄 지 3개월밖에 안 됐음. 거절하면 실례인가',
  '여자친구 친구들이 항상 셋이 만날 때 저를 낀다는 기분이 듦. 이거 기분 나쁜 게 이상한 건가',
  '남자친구 전 여자친구가 같은 직장이라 매일 마주침. 불편하다고 했더니 어쩌라고 함',
];

interface CrawlResult {
  funny: string[];
  judgment: string[];
}

// 본문까지 크롤한 실제 원글 (제목만 X)
export interface CommunityStory {
  title: string;
  body: string;   // 원글 본문 텍스트
  url: string;    // 원글 출처 URL
  source: string; // 사이트명
}

// 본문 크롤 소스 — 리스트에서 글 링크 추출 → 각 글 본문 추출
// linkPattern 그룹1 = 글 경로(상대/절대), bodyMarkers = 본문 컨테이너 시작 패턴들
const STORY_SOURCES: {
  name: string; listUrl: string; base: string; ua: string;
  linkPattern: RegExp; bodyMarkers: RegExp[]; maxPosts: number;
}[] = [
  {
    name: '에펨코리아 유머', listUrl: 'https://www.fmkorea.com/humor', base: 'https://www.fmkorea.com',
    ua: 'desktop',
    linkPattern: /<a href="(\/\d{7,})"\s+class="title"/g,
    bodyMarkers: [/<div[^>]*class="[^"]*xe_content[^"]*"[^>]*>/g, /<article[^>]*>/g],
    maxPosts: 4,
  },
  {
    name: 'DC 싱글벙글', listUrl: 'https://m.dcinside.com/board/bungle', base: 'https://m.dcinside.com',
    ua: 'mobile',
    linkPattern: /href="(\/board\/bungle\/\d+)"/g,
    bodyMarkers: [/<div[^>]*class="[^"]*thum-txtin[^"]*"[^>]*>/g, /<div[^>]*class="[^"]*writing_view_box[^"]*"[^>]*>/g],
    maxPosts: 5,
  },
  {
    name: '클리앙 모두의공원', listUrl: 'https://m.clien.net/service/board/park', base: 'https://m.clien.net',
    ua: 'mobile',
    linkPattern: /href="(\/service\/board\/park\/\d+)[^"]*"/g,
    bodyMarkers: [/<div[^>]*class="[^"]*post_article[^"]*"[^>]*>/g, /<article[^>]*>/g],
    maxPosts: 4,
  },
];

interface SeedCache extends CrawlResult {
  fetchedAt: number;
}

// 크롤링 대상 커뮤니티 설정
// Priority: DC인사이드 > 보배드림 > 클리앙 > 에펨코리아
const UA_MOBILE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const UA_DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const COMMUNITY_SOURCES = [
  {
    // 싱글벙글 갤러리 — 실베(정치글)보다 훨씬 웃긴 짤/썰 전문
    name: 'DC 싱글벙글',
    url: 'https://m.dcinside.com/board/bungle',
    type: 'funny' as const,
    titlePattern: /<span class="subjectin">(?:<b>[^<]*<\/b>\s*)?([가-힣a-zA-Z0-9][^<\n]{7,70})<\/span>/g,
    captureGroup: 1,
    ua: UA_MOBILE,
  },
  {
    name: 'DC인사이드 연애',
    url: 'https://m.dcinside.com/board/lovelove',
    type: 'judgment' as const,
    titlePattern: /<span class="subjectin">(?:<b>[^<]*<\/b>\s*)?([가-힣a-zA-Z0-9][^<\n]{7,70})<\/span>/g,
    captureGroup: 1,
    ua: UA_MOBILE,
  },
  {
    name: '보배드림 유머',
    url: 'https://www.bobaedream.co.kr/list?code=humor',
    type: 'funny' as const,
    titlePattern: /<a[^>]*class="[^"]*subject[^"]*"[^>]*>([^<]{8,80})<\/a>/g,
    captureGroup: 1,
    ua: UA_DESKTOP,
  },
  {
    name: '보배드림 자유',
    url: 'https://www.bobaedream.co.kr/list?code=freeb',
    type: 'funny' as const,
    titlePattern: /<a[^>]*class="[^"]*subject[^"]*"[^>]*>([^<]{8,80})<\/a>/g,
    captureGroup: 1,
    ua: UA_DESKTOP,
  },
  {
    name: '클리앙 모두의공원',
    url: 'https://m.clien.net/service/board/park?od=T31&po=0',
    type: 'funny' as const,
    titlePattern: /data-role="list-title-text" title="([^"]{8,80})"/g,
    captureGroup: 1,
    ua: UA_MOBILE,
  },
  {
    name: '에펨코리아 유머',
    url: 'https://www.fmkorea.com/humor',
    type: 'funny' as const,
    titlePattern: /href="\/(\d+)"[^>]*>([^<&]{8,80})</g,
    captureGroup: 2,
    ua: UA_DESKTOP,
  },
  {
    name: '에펨코리아 핫게',
    url: 'https://www.fmkorea.com/best',
    type: 'funny' as const,
    titlePattern: /href="\/(\d+)"[^>]*>([^<&]{8,80})</g,
    captureGroup: 2,
    ua: UA_DESKTOP,
  },
];

@Injectable()
export class CommunityService {
  private readonly logger = new Logger(CommunityService.name);
  private cache: SeedCache = { funny: [], judgment: [], fetchedAt: 0 };
  private readonly CACHE_TTL = 2 * 60 * 60 * 1000; // 2시간

  async getSeeds(): Promise<{ funny: string[]; judgment: string[] }> {
    if (Date.now() - this.cache.fetchedAt < this.CACHE_TTL && this.cache.funny.length > 0) {
      return { funny: this.cache.funny, judgment: this.cache.judgment };
    }

    const crawled = await this.crawlAll();
    const funny = this.shuffle([...crawled.funny, ...FUNNY_SEED_POOL]).slice(0, 12);
    const judgment = this.shuffle([...crawled.judgment, ...JUDGMENT_SEED_POOL]).slice(0, 12);

    this.cache = { funny, judgment, fetchedAt: Date.now() };
    this.logger.log(`커뮤니티 시드 업데이트: 웃긴썰 ${funny.length}개 (크롤 ${crawled.funny.length}), 판결 ${judgment.length}개 (크롤 ${crawled.judgment.length})`);
    return { funny, judgment };
  }

  // ─── 텍스트 썰 수집 — Google Custom Search로 "웃긴썰 모음" 검색 → 결과 페이지 크롤 ──────
  // 매번 실제 검색이라 소스가 다양하고 최신. 깨끗한 본문 텍스트 추출(vision 불필요).
  private textStoryCache: { stories: CommunityStory[]; fetchedAt: number } = { stories: [], fetchedAt: 0 };

  private readonly SEARCH_QUERIES = [
    '웃긴 썰 모음', '개웃긴 썰 ㅋㅋ', '황당한 경험담 썰', '직장 알바 웃긴 썰',
    '학교 웃긴 썰 모음', '편의점 알바 썰', '군대 웃긴 썰', '소개팅 썰 ㅋㅋ',
    '택시 기사 썰', '웃긴 카톡 썰', '손님 진상 썰 모음', '친구 웃긴 썰',
    '지하철 썰 ㅋㅋ', '식당 알바 썰', '회사 웃긴 일화', '웃긴 실화 썰 모음',
    '소름돋는 썰 모음', '반전 있는 썰 모음', '감동 실화 썰', '뭉클한 이야기 썰',
    '의외의 사실 모음', '알고보니 반전 썰', '미담 썰 모음', '전설의 썰 레전드',
  ];

  // 다양성·신선도 위해 최근 결과 우선 + 매번 다른 쿼리 2개를 랜덤 조합
  private pickQueries(n = 2): string[] {
    const shuffled = this.shuffle([...this.SEARCH_QUERIES]);
    return shuffled.slice(0, n);
  }

  async getTextStories(limit = 12): Promise<CommunityStory[]> {
    if (Date.now() - this.textStoryCache.fetchedAt < this.CACHE_TTL && this.textStoryCache.stories.length > 0) {
      return this.textStoryCache.stories;
    }
    const query = this.SEARCH_QUERIES[Math.floor(Math.random() * this.SEARCH_QUERIES.length)];
    const resultUrls = await this.searchResultUrls(query);

    // 2. 각 결과 페이지에서 본문 텍스트 추출 (일반 <p> 기반, 사이트 무관)
    const out: CommunityStory[] = [];
    for (const url of resultUrls.slice(0, limit)) {
      try {
        const html = await this.fetchHtml(url, UA_DESKTOP);
        const title = this.extractTitle(html);
        const ps = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map((m) =>
          this.decodeHtmlEntities(m[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim(),
        );
        const body = ps
          .filter((t) => { const ko = (t.match(/[가-힣]/g) || []).length; return ko > 15 && ko / Math.max(t.length, 1) > 0.4; })
          .join('\n')
          .slice(0, 1200);
        const host = (() => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return '검색'; } })();
        if (title && body.length >= 80 && !this.isJunk(title + body)) {
          out.push({ title, body, url, source: host });
        }
        await new Promise((r) => setTimeout(r, 200));
      } catch { /* 개별 페이지 실패 무시 */ }
    }

    // 월드스토리뱅크(hobbyspace) 텍스트 썰 병합 — 검색 결과가 적을 때 보완
    const hobby = await this.getHobbyspaceStories(Math.min(limit, 8)).catch(() => [] as CommunityStory[]);
    const merged = this.shuffle([...out, ...hobby]);
    this.textStoryCache = { stories: merged, fetchedAt: Date.now() };
    this.logger.log(`텍스트 썰 수집: ${merged.length}개 (검색 "${query}" ${out.length} + 월드스토리뱅크 ${hobby.length})`);
    return merged;
  }

  private async getHobbyspaceStories(limit = 8): Promise<CommunityStory[]> {
    const out: CommunityStory[] = [];
    try {
      const listHtml = await this.fetchHtml('https://story.hobbyspace.org/', UA_DESKTOP);
      const urls = [...new Set([...listHtml.matchAll(/https:\/\/story\.hobbyspace\.org\/post\/\d+\/[a-z0-9-]+\//g)].map((m) => m[0]))].slice(0, limit);
      for (const url of urls) {
        try {
          const html = await this.fetchHtml(url, UA_DESKTOP);
          const title = this.extractTitle(html);
          const ps = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map((m) =>
            this.decodeHtmlEntities(m[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim(),
          );
          const body = ps
            .filter((t) => { const ko = (t.match(/[가-힣]/g) || []).length; return ko > 20 && ko / Math.max(t.length, 1) > 0.4; })
            .join(' ')
            .slice(0, 900);
          if (title && body.length >= 80 && !this.isJunk(title + body)) {
            out.push({ title, body, url, source: '월드스토리뱅크' });
          }
          await new Promise((r) => setTimeout(r, 200));
        } catch { /* skip */ }
      }
    } catch (e) {
      this.logger.warn(`월드스토리뱅크 수집 실패: ${e instanceof Error ? e.message : String(e)}`);
    }
    return out;
  }

  private isJunk(s: string): boolean {
    return /(대통령|김건희|윤석열|이재명|국민의힘|민주당|구속|검찰|선거|국회의원|속보|코인|주식|부동산|야동|섹스|음란|포르노|토토|도박|카지노|베팅|배팅|불법|마약)/.test(s);
  }

  // 검색 API 통합 — Brave → Serper → Google Custom Search 순으로 시도
  private async searchResultUrls(query: string): Promise<string[]> {
    if (process.env.BRAVE_API_KEY) {
      try {
        const urls = await this.braveSearch(query, process.env.BRAVE_API_KEY);
        if (urls.length) { this.logger.log(`[검색:Brave] "${query}" → ${urls.length}개`); return urls; }
      } catch (e) { this.logger.warn(`[검색:Brave] ${e instanceof Error ? e.message : e}`); }
    }
    if (process.env.SERPER_API_KEY) {
      try {
        const urls = await this.serperSearch(query, process.env.SERPER_API_KEY);
        if (urls.length) { this.logger.log(`[검색:Serper] "${query}" → ${urls.length}개`); return urls; }
      } catch (e) { this.logger.warn(`[검색:Serper] ${e instanceof Error ? e.message : e}`); }
    }
    if (process.env.GOOGLE_SEARCH_API_KEY && process.env.GOOGLE_SEARCH_CX) {
      try {
        const api = `https://www.googleapis.com/customsearch/v1?key=${process.env.GOOGLE_SEARCH_API_KEY}&cx=${process.env.GOOGLE_SEARCH_CX}&q=${encodeURIComponent(query)}&num=10&lr=lang_ko`;
        const json = JSON.parse(await this.fetchHtml(api, UA_DESKTOP));
        const urls = (json.items ?? []).map((it: { link: string }) => it.link).filter(Boolean);
        if (urls.length) { this.logger.log(`[검색:Google] "${query}" → ${urls.length}개`); return urls; }
      } catch (e) { this.logger.warn(`[검색:Google] ${e instanceof Error ? e.message : e}`); }
    }
    this.logger.warn('검색 API 미설정/실패');
    return [];
  }

  // Brave Search API → 결과 URL
  private braveSearch(query: string, apiKey: string): Promise<string[]> {
    const path = `/res/v1/web/search?q=${encodeURIComponent(query)}&country=kr&search_lang=ko&count=10`;
    return new Promise((resolve, reject) => {
      const req = https.request(
        { hostname: 'api.search.brave.com', path, method: 'GET',
          headers: { 'X-Subscription-Token': apiKey, 'Accept': 'application/json' }, timeout: 15000 },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (d: Buffer) => chunks.push(d));
          res.on('end', () => {
            try {
              const json = JSON.parse(Buffer.concat(chunks).toString());
              if (res.statusCode !== 200) return reject(new Error(`Brave ${res.statusCode}`));
              resolve((json.web?.results ?? []).map((r: { url: string }) => r.url).filter(Boolean));
            } catch (e) { reject(e); }
          });
        },
      );
      req.on('timeout', () => { req.destroy(); reject(new Error('Brave timeout')); });
      req.on('error', reject);
      req.end();
    });
  }

  // 검색 결과 "웃긴썰 모음" 페이지들에서 짤 이미지 추출 (매번 다른 쿼리 2개 → 다양성)
  async getSearchImages(maxImages = 20): Promise<{ imageUrl: string; postUrl: string }[]> {
    const queries = this.pickQueries(2);
    const out: { imageUrl: string; postUrl: string }[] = [];
    const seenPages = new Set<string>();
    for (const query of queries) {
      const urls = await this.searchResultUrls(query);
      // 크롤 가능한 블로그/커뮤 페이지만 (유튜브·핀터레스트 등 제외), 중복 페이지 제외
      const pages = urls
        .filter((u) => /tistory\.com|blog\.naver\.com|ruliweb\.com|clien\.net|instiz\.net/.test(u) && !seenPages.has(u))
        .slice(0, 3);
      for (const pageUrl of pages) {
        seenPages.add(pageUrl);
        try {
          const html = await this.fetchHtml(pageUrl, UA_DESKTOP);
          const imgs = [...html.matchAll(/<img[^>]+(?:data-url|data-src|data-lazy-src|src)="(https?:\/\/[^"]+)"/gi)]
            .map((m) => m[1])
            .filter((u) => /(kakaocdn|daumcdn|pstatic|img\d?\.ruliweb|dcinside)/.test(u)
              && !/(icon|profile|emoticon|banner|logo|button|thumb_|\/img\/20\d\d\/icon|\.svg)/i.test(u));
          for (const imageUrl of [...new Set(imgs)].slice(0, 8)) out.push({ imageUrl, postUrl: pageUrl });
          await new Promise((r) => setTimeout(r, 200));
        } catch { /* 개별 페이지 실패 무시 */ }
      }
    }
    this.logger.log(`[검색짤] [${queries.join(', ')}] → 짤 ${out.length}개`);
    return this.shuffle(out).slice(0, maxImages);
  }

  // Serper(serper.dev) 구글 검색 → organic 결과 URL
  private serperSearch(query: string, apiKey: string): Promise<string[]> {
    const payload = JSON.stringify({ q: query, gl: 'kr', hl: 'ko', num: 10 });
    return new Promise((resolve, reject) => {
      const req = https.request(
        {
          hostname: 'google.serper.dev', path: '/search', method: 'POST',
          headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
          timeout: 15000,
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (d: Buffer) => chunks.push(d));
          res.on('end', () => {
            try {
              const json = JSON.parse(Buffer.concat(chunks).toString());
              if (res.statusCode !== 200) return reject(new Error(`Serper ${res.statusCode}: ${json?.message ?? ''}`));
              resolve((json.organic ?? []).map((o: { link: string }) => o.link).filter(Boolean));
            } catch (e) { reject(e); }
          });
        },
      );
      req.on('timeout', () => { req.destroy(); reject(new Error('Serper timeout')); });
      req.on('error', reject);
      req.write(payload); req.end();
    });
  }

  // ─── 짤(이미지) 수집 — 커뮤니티는 재밌는 썰을 스크린샷 이미지로 많이 올림 ──────
  // 이 이미지들을 비전(OpenAI)으로 읽어 실제 썰 텍스트를 추출한다 (ContentService)
  private zzalCache: { images: { imageUrl: string; postUrl: string }[]; fetchedAt: number } = { images: [], fetchedAt: 0 };

  // 짤 이미지 소스 — 리스트에서 글 링크 추출 → 각 글의 content 이미지 1장
  // (에펨·더쿠는 Fly 데이터센터 IP 차단/JS라 제외 — 프록시 필요)
  private readonly ZZAL_SOURCES = [
    {
      name: 'DC 실베', listUrl: 'https://m.dcinside.com/board/dcbest', base: 'https://m.dcinside.com', ua: UA_MOBILE,
      linkRe: /\/board\/dcbest\/\d+/g,
      imgRe: /https?:\/\/dccdn\d+\.dcinside\.co\.kr\/viewimage\.php\?no=[0-9a-f]+/i,
    },
    {
      name: 'DC 싱글벙글', listUrl: 'https://m.dcinside.com/board/bungle', base: 'https://m.dcinside.com', ua: UA_MOBILE,
      linkRe: /\/board\/bungle\/\d+/g,
      imgRe: /https?:\/\/dccdn\d+\.dcinside\.co\.kr\/viewimage\.php\?no=[0-9a-f]+/i,
    },
    {
      name: '루리웹 유머', listUrl: 'https://bbs.ruliweb.com/community/board/300143/list?view=default', base: 'https://bbs.ruliweb.com', ua: UA_DESKTOP,
      linkRe: /\/community\/board\/300143\/read\/\d+/g,
      imgRe: /https?:\/\/i\d\.ruliweb\.com\/[^"'\s]+\.(?:jpg|jpeg|png|gif)/i,
    },
    {
      name: '보배 유머', listUrl: 'https://www.bobaedream.co.kr/list?code=humor', base: 'https://www.bobaedream.co.kr', ua: UA_DESKTOP,
      linkRe: /\/view\?code=humor&No=\d+/g,
      imgRe: /https?:\/\/file\d\.bobaedream\.co\.kr\/humor\/[^"'\s]+\.(?:jpg|jpeg|png)/i,
    },
  ];

  async getZzalImages(perSource = 8): Promise<{ imageUrl: string; postUrl: string }[]> {
    if (Date.now() - this.zzalCache.fetchedAt < this.CACHE_TTL && this.zzalCache.images.length > 0) {
      return this.zzalCache.images;
    }
    const perSourceResults = await Promise.all(
      this.ZZAL_SOURCES.map(async (src) => {
        const out: { imageUrl: string; postUrl: string }[] = [];
        try {
          const listHtml = await this.fetchHtml(src.listUrl, src.ua);
          const paths = [...new Set([...listHtml.matchAll(src.linkRe)].map((m) => m[0]))].slice(0, perSource);
          for (const path of paths) {
            try {
              const postUrl = path.startsWith('http') ? path : src.base + path;
              const html = await this.fetchHtml(postUrl, src.ua);
              const m = html.match(src.imgRe);
              if (m) out.push({ imageUrl: m[0], postUrl });
              await new Promise((r) => setTimeout(r, 200));
            } catch { /* 개별 글 실패 무시 */ }
          }
          this.logger.log(`[짤:${src.name}] ${out.length}개 이미지`);
        } catch (e) {
          this.logger.warn(`[짤:${src.name}] 수집 실패: ${e instanceof Error ? e.message : String(e)}`);
        }
        return out;
      }),
    );
    // 검색("웃긴썰 모음")으로 찾은 큐레이션 페이지의 짤도 합침 (품질 높은 소스)
    const searchImages = await this.getSearchImages().catch(() => []);
    // 검색짤을 앞쪽에 (우선 비전 처리), 직접소스 짤을 뒤에
    const merged = [...searchImages, ...this.shuffle(perSourceResults.flat())];
    this.zzalCache = { images: merged, fetchedAt: Date.now() };
    this.logger.log(`짤 이미지 수집: 총 ${merged.length}개 (검색 ${searchImages.length} + 직접소스 ${merged.length - searchImages.length})`);
    return merged;
  }

  // ─── 본문까지 크롤한 실제 원글 수집 (제목만 X) ───────────────────────────
  private storyCache: { stories: CommunityStory[]; fetchedAt: number } = { stories: [], fetchedAt: 0 };

  async getStories(): Promise<CommunityStory[]> {
    if (Date.now() - this.storyCache.fetchedAt < this.CACHE_TTL && this.storyCache.stories.length > 0) {
      return this.storyCache.stories;
    }
    const results = await Promise.allSettled(STORY_SOURCES.map((s) => this.crawlStories(s)));
    const stories: CommunityStory[] = [];
    for (const r of results) if (r.status === 'fulfilled') stories.push(...r.value);

    this.storyCache = { stories: this.shuffle(stories), fetchedAt: Date.now() };
    this.logger.log(`원글 본문 수집: ${stories.length}개 (${STORY_SOURCES.map((s) => s.name).join(', ')})`);
    return this.storyCache.stories;
  }

  private async crawlStories(src: (typeof STORY_SOURCES)[number]): Promise<CommunityStory[]> {
    const ua = src.ua === 'mobile' ? UA_MOBILE : UA_DESKTOP;
    const out: CommunityStory[] = [];
    try {
      const listHtml = await this.fetchHtml(src.listUrl, ua);
      src.linkPattern.lastIndex = 0;
      const paths = [...new Set([...listHtml.matchAll(src.linkPattern)].map((m) => m[1]))].slice(0, src.maxPosts);
      for (const p of paths) {
        try {
          const url = p.startsWith('http') ? p : src.base + p;
          const html = await this.fetchHtml(url, ua);
          const title = this.extractTitle(html);
          const body = this.extractBody(html, src.bodyMarkers);
          if (this.isGoodStory(title, body)) {
            out.push({ title, body, url, source: src.name });
          }
          await new Promise((r) => setTimeout(r, 300));
        } catch { /* 개별 글 실패 무시 */ }
      }
      this.logger.log(`[${src.name}] 원글 본문 ${out.length}개 수집 (링크 ${paths.length})`);
    } catch (e) {
      this.logger.warn(`[${src.name}] 본문 크롤 실패: ${e instanceof Error ? e.message : String(e)}`);
    }
    return out;
  }

  private extractTitle(html: string): string {
    const m = html.match(/<title>([^<]+)<\/title>/);
    if (!m) return '';
    // 사이트명 꼬리표 제거 (" - 실시간 베스트 갤러리", " | 보배드림" 등)
    return this.decodeHtmlEntities(m[1].split(/[-|]/)[0].trim()).slice(0, 80);
  }

  private extractBody(html: string, markers: RegExp[]): string {
    for (const marker of markers) {
      marker.lastIndex = 0;
      const m = marker.exec(html);
      if (!m) continue;
      // 컨테이너 시작 이후 큰 덩어리를 잘라 태그 제거 (중첩 div 대응)
      const chunk = html.slice(m.index + m[0].length, m.index + m[0].length + 5000);
      const text = this.decodeHtmlEntities(
        chunk
          .replace(/<script[\s\S]*?<\/script>/gi, '')
          .replace(/<style[\s\S]*?<\/style>/gi, '')
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/<\/(p|div)>/gi, '\n')
          .replace(/<[^>]+>/g, ' '),
      ).replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
      if (text.length >= 60) return text.slice(0, 700);
    }
    return '';
  }

  // 썰로 쓸 만한 글인지 — 길이·내러티브·노이즈 필터
  private isGoodStory(title: string, body: string): boolean {
    if (!title || body.length < 60 || body.length > 700) return false;
    const junk = /(대통령|김건희|윤석열|이재명|국민의힘|민주당|구속|검찰|재판|선거|국회|의원|장관|정부|속보|단독|폭로|확진|참사|규탄|시위|탄핵|코인|주식|부동산|환율|야동|섹스|음란|포르노)/;
    if (junk.test(title) || junk.test(body)) return false;
    // 한글 비율 60% 이상 (영어/숫자/이미지캡션 글 제외)
    const ko = (body.match(/[가-힣]/g) || []).length;
    if (ko / body.length < 0.4) return false;
    return true;
  }

  private decodeHtmlEntities(text: string): string {
    return text
      .replace(/&quot;/g, '"').replace(/&#34;/g, '"')
      .replace(/&amp;/g, '&').replace(/&#38;/g, '&')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&apos;/g, "'").replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, ' ').replace(/&#\d+;/g, '');
  }

  private async crawlAll(): Promise<CrawlResult> {
    const funny: string[] = [];
    const judgment: string[] = [];

    const results = await Promise.allSettled(
      COMMUNITY_SOURCES.map(async (src) => {
        const titles = await this.crawlSite(src.url, src.titlePattern, src.name, src.captureGroup ?? 1, src.ua);
        return { type: src.type, titles };
      }),
    );

    for (const result of results) {
      if (result.status === 'fulfilled') {
        if (result.value.type === 'funny') funny.push(...result.value.titles);
        else judgment.push(...result.value.titles);
      }
    }

    return { funny: [...new Set(funny)], judgment: [...new Set(judgment)] };
  }

  private async crawlSite(url: string, pattern: RegExp, siteName: string, captureGroup = 1, ua?: string): Promise<string[]> {
    try {
      const html = await this.fetchHtml(url, ua);
      pattern.lastIndex = 0;
      const matches = [...html.matchAll(pattern)];
      const titles = matches
        .map(m => this.decodeHtmlEntities((m[captureGroup] ?? m[1]).trim().replace(/\s+/g, ' ')))
        .filter(t =>
          t.length >= 8 &&
          t.length <= 80 &&
          !t.includes('광고') &&
          !t.includes('공지') &&
          !t.includes('[공지]') &&
          !t.includes('이용 안내') &&
          !t.includes('이용규칙') &&
          !t.includes('운영 규정') &&
          !t.includes('운영자') &&
          !/^(Login|Sign|회원가입|로그인|\d+$)/.test(t) &&
          !/(야동|섹스|떡치|물고빨|성관계|야설|음란|포르노|불법)/i.test(t) &&
          // 정치·뉴스·시사 노이즈 제외 (DC 실베 등에 정치글 범람 → 썰 소재로 부적합)
          !/(대통령|김건희|윤석열|이재명|국민의힘|민주당|구속|검찰|재판|선거|국회|의원|장관|정부|속보|단독|폭로|확진|참사|규탄|시위|탄핵|코인|주식|부동산|환율)/i.test(t),
        )
        .slice(0, 8);

      if (titles.length > 0) {
        this.logger.log(`[${siteName}] ${titles.length}개 제목 파싱`);
      } else {
        this.logger.warn(`[${siteName}] 제목 0개 (HTML len=${html.length})`);
      }
      return titles;
    } catch (err) {
      this.logger.warn(`[${siteName}] 크롤링 실패: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  }

  private fetchHtml(url: string, ua?: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const parsed = new URL(url);
      const lib = parsed.protocol === 'https:' ? https : http;
      const userAgent = ua ?? UA_DESKTOP;

      const req = lib.get(
        {
          hostname: parsed.hostname,
          path: parsed.pathname + parsed.search,
          headers: {
            'User-Agent': userAgent,
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
            'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7',
            'Accept-Encoding': 'gzip, deflate, br',
            'Cache-Control': 'no-cache',
            'Pragma': 'no-cache',
            'Referer': `https://${parsed.hostname}/`,
          },
        },
        (res) => {
          if ((res.statusCode === 301 || res.statusCode === 302 || res.statusCode === 308) && res.headers.location) {
            res.resume();
            const next = res.headers.location.startsWith('http')
              ? res.headers.location
              : `${parsed.protocol}//${parsed.hostname}${res.headers.location}`;
            this.fetchHtml(next, ua).then(resolve).catch(reject);
            return;
          }
          const chunks: Buffer[] = [];
          res.on('data', (d: Buffer) => chunks.push(d));
          res.on('end', () => {
            const buf = Buffer.concat(chunks);
            const enc = res.headers['content-encoding'];
            if (enc === 'gzip') {
              zlib.gunzip(buf, (e, r) => e ? reject(e) : resolve(r.toString('utf-8')));
            } else if (enc === 'br') {
              zlib.brotliDecompress(buf, (e, r) => e ? reject(e) : resolve(r.toString('utf-8')));
            } else if (enc === 'deflate') {
              zlib.inflate(buf, (e, r) => e ? reject(e) : resolve(r.toString('utf-8')));
            } else {
              resolve(buf.toString('utf-8'));
            }
          });
        },
      );
      req.setTimeout(10000, () => { req.destroy(); reject(new Error('timeout')); });
      req.on('error', reject);
    });
  }

  private shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
}
