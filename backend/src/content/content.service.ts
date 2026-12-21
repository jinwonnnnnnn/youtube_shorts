import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import { cleanComment, fallbackComment } from './engagement';
import * as https from 'https';

export interface ThemedTopics {
  theme: string;         // 테마명 (중복 방지 키)
  topics: string[];      // 해당 테마의 주제 목록
}

export interface CategoryConfig {
  name: string;
  keywords: string;
  targetAge: string;
  uploadHour: number;
  uploadMinute: number;
  cronExpression: string;
  themedTopics: ThemedTopics[];
  // 하위호환용 (pickSubTopic 내부에서 자동 생성)
  get subTopics(): string[];
}

function makeCategoryConfig(base: Omit<CategoryConfig, 'subTopics'>): CategoryConfig {
  return Object.assign(base, {
    get subTopics() {
      return base.themedTopics.flatMap((t) => t.topics);
    },
  });
}

export const CATEGORIES: CategoryConfig[] = [
  makeCategoryConfig({
    name: '유익한영상',
    keywords: '재테크 꿀팁, 절약, 생활정보, 심리학, 뇌과학, 역사 비하인드, 과학 상식',
    targetAge: '20-40대',
    uploadHour: 12,
    uploadMinute: 0,
    cronExpression: '0 3 * * *',
    themedTopics: [
      {
        theme: '재테크',
        topics: [
          'ISA 계좌 연 200만원 세금 0원 만드는 법',
          '파킹통장 vs 적금, 1000만원 넣으면 5년 후 차이',
          '연말정산 환급 50만원 더 받는 직장인 꿀팁',
          '신용카드 포인트 연 30만원 현금화하는 법',
          '청약통장 10년 넣으면 진짜 집이 생기나',
          '20대에 ETF 월 10만원 넣으면 30년 후 얼마',
          '전세 보증금 지키는 방법, 등기부 등본 보는 법',
          '보험료 30% 줄이는 방법, 불필요한 특약 정리',
          '비상금 얼마가 적당한가, 통장 분리 전략',
          '주택청약 1순위 만드는 조건과 납입 전략',
        ],
      },
      {
        theme: '심리학',
        topics: [
          '첫인상이 0.1초에 결정된다는 게 사실인 이유',
          '거짓말하는 사람의 눈, 과학으로 잡아내는 법',
          '설득의 심리학, 상대가 YES 하게 만드는 원리',
          '자존감 높은 사람과 낮은 사람의 결정적 차이',
          '공감 능력이 높으면 실제로 더 성공하는 이유',
          '완벽주의가 오히려 성과를 망치는 뇌과학 이유',
          '기다리게 하면 더 원한다, 희소성의 심리 원리',
          '상대방 이름을 자주 부르면 생기는 심리 효과',
          '사람이 결정을 후회하는 뇌과학적 이유',
          '군중 속에서 아무도 안 돕는 방관자 효과 실화',
        ],
      },
      {
        theme: '뇌과학',
        topics: [
          '잠을 자는 동안 뇌가 하는 충격적인 일',
          '스마트폰을 보면 뇌에서 실제로 일어나는 일',
          '음악을 들으면 뇌가 반응하는 방식, 실화임?',
          '멀티태스킹이 뇌를 망가뜨리는 과학적 이유',
          '습관이 뇌에 새겨지는 원리, 21일의 진실',
          '도파민이 뭔지 알면 SNS를 못 끊는 이유가 보임',
          '냄새가 기억을 가장 강하게 불러오는 이유',
          '스트레스를 받으면 뇌가 실제로 줄어든다는 사실',
          '뇌가 지루함을 느끼면 창의성이 높아지는 이유',
          '좋아하는 사람 앞에서 말문이 막히는 뇌과학 원인',
        ],
      },
      {
        theme: '역사상식',
        topics: [
          '콜라가 원래 마약이었다는 사실 아는 사람?',
          '포스트잇이 실패한 접착제에서 탄생한 이야기',
          '고대 로마인들이 치약 대신 쓴 충격적인 것',
          '바나나 맛이 50년 전과 완전히 달랐던 이유',
          '닌텐도가 원래 화투 회사였다는 사실',
          '알렉산더 대왕이 죽은 날 전 세계에 일어난 일',
          '한국 최초의 라면은 돼지기름으로 만들어졌다',
          '와이파이 발명한 게 여배우였다는 실화',
          '냉장고 없던 시대에 얼음 배달부가 있었다',
          '세계 2차대전 중 암호 해독으로 전쟁을 끝낸 사람',
        ],
      },
      {
        theme: '과학자연',
        topics: [
          '문어가 지능이 높은 이유, 뇌가 다리에 있음',
          '빛보다 빠른 건 없는데 우주가 팽창하는 역설',
          '인간 몸속에 있는 세균 수가 세포보다 많다는 사실',
          '개미가 자기 무게 50배를 드는 원리',
          '사막에서 선인장이 물을 저장하는 진짜 메커니즘',
          '심해 1만 미터에서 살아있는 생물이 발견된 이야기',
          '지구가 자전하면서 생기는 코리올리 힘의 충격',
          '번개가 1초에 100번 이상 떨어지는 이유',
          '달이 없으면 지구 하루가 6시간이 되는 이유',
          '양자역학에서 관찰만 해도 결과가 바뀌는 원리',
        ],
      },
      {
        theme: '건강의학',
        topics: [
          '커피 하루 몇 잔이 진짜 건강에 좋은가',
          '걷기 vs 달리기, 살을 빼려면 뭐가 맞을까',
          '잠이 부족하면 살이 찌는 의학적 이유',
          '아침 공복에 운동하면 생기는 진짜 일',
          '항생제를 다 먹어야 하는 이유, 안 먹으면 생기는 일',
          '비타민 D 부족이 우울증과 연결되는 이유',
          '소금을 줄이면 혈압이 얼마나 내려가나',
          '수술 전 금식하는 진짜 의학적 이유',
        ],
      },
      {
        theme: '기술AI',
        topics: [
          'ChatGPT가 틀린 걸 확신하며 말하는 이유',
          'AI가 그린 그림과 사람이 그린 그림 구분법',
          '딥페이크 영상 속이는 방법과 탐지 기술',
          '자율주행차가 사고 날 때 누구 잘못인지 법적 문제',
          '양자컴퓨터가 나오면 비밀번호가 의미 없어지는 이유',
          '넷플릭스 추천 알고리즘이 당신을 조종하는 방식',
        ],
      },
      {
        theme: '언어문화',
        topics: [
          '세상에서 가장 배우기 어려운 언어 TOP 3 이유',
          '같은 단어인데 나라마다 뜻이 완전히 다른 경우',
          '한국어에만 있는 개념, 외국어로 번역 불가능한 말',
          '일본에서 절대 하면 안 되는 실수 모음',
          '미국인이 한국 문화에서 가장 충격받는 것',
          '프랑스 사람들이 영어 단어 쓰는 걸 법으로 금지한 이유',
        ],
      },
      {
        theme: '생활꿀팁',
        topics: [
          '이사할 때 아무도 안 알려주는 꿀팁 모음',
          '전기세 매달 3만원 아끼는 집에서 하는 일',
          '옷에 묻은 얼룩 종류별 지우는 법',
          '냉장고 정리만 잘해도 식비 월 5만원 아끼는 법',
          '중고나라·당근 사기 안 당하는 법',
          '휴대폰 배터리 오래 쓰는 진짜 방법',
        ],
      },
    ],
  }),
  makeCategoryConfig({
    name: '이거누구잘못임?',
    keywords: '연애, 데이트, 커플 갈등, 남녀, 소개팅, 썸, 관계 판결',
    targetAge: '20-30대',
    uploadHour: 22,
    uploadMinute: 0,
    cronExpression: '0 13 * * *',
    themedTopics: [
      {
        theme: '데이트비용',
        topics: [
          '밥값 항상 내다가 반반하자고 했더니 기분 나빠함',
          '소개팅 첫만남에서 남자가 각자 내자고 했을 때',
          '사귄 지 2년인데 여전히 남자가 다 내야 하나',
          '여자친구가 비싼 식당만 가자고 하는데 말해야 하나',
          '데이트 비용 아끼자고 했더니 나보다 돈이 중요하냐고 함',
          '남자친구가 생일 선물 안 사준 거, 이거 누구잘못임?',
          '커플끼리 가계부 쓰자고 했더니 싫다고 함',
        ],
      },
      {
        theme: '연락소통',
        topics: [
          '읽씹하고 4시간 뒤 답장하는 거 화내면 이상한 건가',
          '친구들이랑 있으면 연락 안 된다는 거 이해해야 하나',
          '자기 전 굿나잇 문자 안 보내면 서운한 게 지나친 건가',
          '하루에 연락 몇 번이 적당한지 싸우는 커플',
          '연락은 내가 먼저만 하는 거 같은데 이거 괜찮은 건가',
          '전화 중에 갑자기 끊는 거 예의 없는 거 아닌가',
          '카톡 읽고도 답 안 하는 이유가 뭔지 모르겠음',
        ],
      },
      {
        theme: '약속우선순위',
        topics: [
          '여자친구 생일에 친구 결혼식이 겹쳤을 때',
          '남자친구가 게임 때문에 데이트 약속을 자꾸 미룸',
          '친구 모임이랑 커플 기념일이 겹쳤을 때',
          '갑자기 약속 취소하는 여자친구, 이거 납득이 안 됨',
          '회식 있다고 데이트 취소하는 게 맞는 건가',
          '가족 행사랑 데이트가 겹쳤을 때 어떻게 해야 하나',
          '여행 계획 다 세웠는데 상대방이 갑자기 싫다고 함',
        ],
      },
      {
        theme: '이성친구전연인',
        topics: [
          '남자친구 이성 친구가 새벽에 연락하는 거 이상한가',
          '여자친구가 전 남자친구랑 친구라고 둘이 만남',
          '이성 친구랑 밥 먹는 거 왜 말 안 했냐고 따지면 의심쟁이인가',
          '전 연인한테 아직도 연락 오는 거 신고해야 하나',
          '남자친구 전 여자친구가 인스타 DM으로 안부 물어봄',
          '이성 동기랑 둘이 술 먹고 온 거 화내면 내가 이상한 건가',
        ],
      },
      {
        theme: 'SNS사생활',
        topics: [
          '남자친구가 SNS에 커플 사진 올리기 싫어함',
          '여자친구 인스타 스토리에 낯선 남자들이 자꾸 등장함',
          '사귀는데 SNS에 솔로인 척 하는 게 이해 안 됨',
          '상대방 SNS 팔로워 중에 모르는 이성이 많음',
          '여자친구가 남자친구 사진을 SNS에 못 올리게 함',
          '남자친구 카톡 잠금화면에 여자 이름 뜬 거 봤는데',
        ],
      },
      {
        theme: '결혼가족',
        topics: [
          '결혼 이야기 꺼냈더니 아직 생각 없다고 함, 이거 이별 신호인가',
          '시어머니가 매주 집에 오겠다고 하는데 거절해도 되나',
          '장모님이 우리 생활비 관리하겠다고 하심',
          '남자친구 부모님이 직업 보고 반대하는 거 극복할 수 있나',
          '결혼 준비 비용을 나누는 기준이 뭔지 모르겠음',
          '시댁 명절 때 무조건 가야 하는 건지 너무 힘듦',
          '장인어른이 결혼 조건으로 집 사오라고 하심',
        ],
      },
      {
        theme: '직장경력',
        topics: [
          '취직하려고 지방 가야 하는데 여자친구가 싫다고 함',
          '야근이 많은 직장이랑 연애하면 이게 맞는 건가',
          '남자친구가 내 연봉 보고 태도가 달라진 거 같음',
          '직장 동료를 좋아하게 됐는데 고백해도 되는 건가',
          '해외 발령 났는데 여자친구가 기다려줄지 모르겠음',
        ],
      },
      {
        theme: '소개팅썸',
        topics: [
          '썸 타다 고백했는데 좋은 친구로 있고 싶다고 함',
          '소개팅 나가서 밥만 먹고 연락 두절인 거 예의 없는 건가',
          '여사친이 갑자기 고백했는데 어떻게 해야 하나',
          '소개팅에서 다음에 또 보자고 했는데 3일째 연락 없음',
          '썸남이 나한테만 다정하게 구는 건지 원래 그런 건지 모르겠음',
          '친구 소개팅 자리에서 다른 사람한테 끌렸을 때',
        ],
      },
    ],
  }),
  makeCategoryConfig({
    name: 'Funny Stories',
    keywords: '웃긴썰, 직장썰, 황당한 일상, 공감썰, 실화 에피소드',
    targetAge: '20-30대 전반',
    uploadHour: 20,
    uploadMinute: 0,
    cronExpression: '0 11 * * *',
    themedTopics: [
      {
        theme: '직장상사',
        topics: [
          '직장 상사가 회식 자리에서 저지른 황당한 실수',
          '팀장님이 내 메일을 전체 공개로 잘못 보낸 사건',
          '상사가 내 노트북 화면을 몰래 보다가 걸린 이야기',
          '부장님이 카톡 잘못 보내서 팀 전체가 조용해진 날',
          '신입 때 상사한테 실수로 반말한 그날의 기억',
          '회사 면접관이 내 이력서 보다가 웃음 터트린 사건',
        ],
      },
      {
        theme: '알바',
        topics: [
          '편의점 알바 중 손님이 1원짜리로 계산하겠다고 한 이야기',
          '치킨집 알바하다가 황당한 주문 받은 실화',
          '카페 알바 중 주문 잘못 받아서 생긴 레전드 사건',
          '마트 계산대 알바 중 벌어진 황당한 실화',
          '헬스장 알바 중 목격한 진짜 웃긴 장면',
          '독서실 알바 중에 일어난 말도 안 되는 일',
          'PC방 알바 중 손님한테 받은 황당한 부탁',
        ],
      },
      {
        theme: '학교학원',
        topics: [
          '수업 중에 선생님이 저지른 황당한 실수',
          '시험 시간에 옆 친구가 한 믿을 수 없는 행동',
          '교수님 강의 중에 내가 저지른 레전드 실수',
          '수학여행에서 생긴 진짜 웃긴 레전드 사건',
          '학원에서 선생님이 학부모한테 잘못 연락한 사건',
          '고3 때 모의고사 시간에 일어난 황당한 일',
        ],
      },
      {
        theme: '교통대중교통',
        topics: [
          '지하철에서 목격한 진짜 말 안 되는 장면',
          '버스 기사님이 손님한테 한 황당한 말',
          '택시 기사님이 목적지 보고 보인 반응 실화',
          '카카오택시 기사님과 나눈 레전드 대화',
          'KTX에서 옆자리 승객이 저지른 황당한 행동',
          '자전거로 출근하다가 겪은 말도 안 되는 상황',
        ],
      },
      {
        theme: '해외여행',
        topics: [
          '해외 식당에서 주문 실수로 초대형 사고 친 이야기',
          '외국 공항에서 한국어로 말했다가 생긴 레전드 사건',
          '유럽 기차에서 내려야 할 역 지나친 실화',
          '해외 호텔에서 룸서비스 잘못 시켜서 생긴 일',
          '일본 여행 중에 지하철에서 겪은 황당한 상황',
          '해외에서 화장실 못 찾다가 생긴 레전드 사건',
        ],
      },
      {
        theme: '이웃아파트',
        topics: [
          '아파트 층간소음으로 위아래 전쟁이 난 실화',
          '이웃집 택배를 잘못 받았다가 생긴 황당한 일',
          '엘리베이터에서 이웃이랑 어색하게 만난 실화',
          '옆집에서 들리는 소리가 너무 황당해서 신고함',
        ],
      },
      {
        theme: '가족부모',
        topics: [
          '부모님이 스마트폰 때문에 저지른 레전드 실수',
          '할머니가 카카오톡 처음 쓰다가 벌어진 일',
          '가족 단톡방에서 아빠가 잘못 보낸 메시지 실화',
          '명절 때 친척 질문에 진짜 황당한 대답이 나온 이야기',
        ],
      },
      {
        theme: '병원약국',
        topics: [
          '병원 진찰 중에 의사가 참지 못하고 웃은 이유',
          '약국에서 처방전 보고 약사가 한 황당한 말',
          '응급실에서 실제로 있었던 웃긴 오해 사건',
          '한의원에서 침 맞다가 생긴 황당한 실화',
        ],
      },
      {
        theme: '쇼핑소비',
        topics: [
          '중고나라 직거래 현장에서 벌어진 황당한 일',
          '당근마켓 거래 중 상대방이 한 믿기 어려운 행동',
          '온라인 쇼핑 후기 잘못 달았다가 생긴 사건',
          '마트에서 할인 쿠폰 쓰다가 생긴 레전드 실수',
          '편의점에서 유통기한 지난 거 먹다가 생긴 일',
        ],
      },
    ],
  }),
];

// 일반 카테고리 순환용 (Funny Stories 제외)
export const ROTATING_CATEGORIES = CATEGORIES.filter((c) => c.name !== 'Funny Stories');

// 채널 실데이터 기반 "조회수 터지는 공식" — 후보 선별·제목 생성 프롬프트에 공통 주입
const WINNING_FORMULA = `[조회수 터지는 공식 — 실제 데이터 검증됨]
- 잘 되는 유형(1000뷰+): ①유명인/권위자 등장 + 예상 밖 반전("강호동이 벌벌 떨던 사람", "교수님 질문 반전") ②집단/직군 + 경고형 수식어("함부로 건드리면 안 되는 운동선수들", "절대 건드리면 안 되는 ~") ③황당한 일상 + ㅋㅋ("자동문을 손으로 열려던 두 남자")
- 반드시 "단일 강력한 썰 하나". 여러 썰 나열·모음·모호한 니치 소재는 조회수 폭망(3~6뷰).
- 제목: 궁금증/반전 암시, 유명인·직함·집단명사 활용, "레전드/ㅋㅋ/반전" 키워드 효과적. 30자 이내.`;

// 쇼츠 대본 공통 규칙 — 시청 유지율(2차 확산) 개선용 (2026-11-14)
// 진단: 상위 영상 9개가 1,070~1,309뷰에서 정체 = 테스트 풀은 통과, 2차 확산 실패.
// 원인: 매번 같은 도입부("나 오늘 ~ 봤는데"), 50~80초 장문, 펀치라인 없는 결말, 고정 아웃트로.
const SHORTS_SCRIPT_RULES = `[쇼츠 대본 규칙 — 시청 유지율 최우선, 반드시 지킬 것]
1. 첫 문장 = 훅 (2초 안에 읽힘): 이야기의 가장 강한 갈등이나 반전 예고를 첫 문장에 넣는다.
   - 금지 도입부: "나 오늘 ~ 봤는데", "오늘 ~ 썰", "썰 하나 풀어줄게", "진짜 놀라운 썰", "얘들아"
   - 좋은 예: "강호동이 유일하게 고개 숙인 사람, 씨름 감독이었어." / "부장님한테 반말 보냈는데 답장이 더 무서웠어."
2. 길이: 180~260자 (약 25~40초). 반전과 무관한 배경·연도·경력 나열은 과감히 생략.
3. 구조: 상황 → 갈등 → 반전(펀치라인). 반전은 마지막 1~2문장에 둔다.
4. 마무리: "공감되면 좋아요~", "댓글로 알려줘요" 같은 고정 멘트 금지.
   펀치라인으로 끝내거나, 이 썰에만 맞는 짧은 질문 1개로 끝낸다 (예: "너라면 이때 뭐라고 했을 것 같아?").
5. 짧은 문장, 대사는 직접 인용. 문장마다 다음이 궁금해야 한다.`;

// 분석 에이전트(AnalyticsService, 매일 04:00 KST) 결과를 제작 프롬프트에 주입 — 피드백 루프
// 고정 규칙(SHORTS_SCRIPT_RULES·WINNING_FORMULA)이 항상 우선. 힌트는 그 안에서의 방향 조정용
function analyticsBlock(hints?: string): string {
  const h = (hints ?? '').trim();
  return h ? `\n\n📊 채널 데이터 분석 기반 지침 (위 규칙·금지어가 우선, 충돌하면 무시):\n${h}` : '';
}

export interface GeneratedContent {
  title: string;
  description: string;
  script: string;
  category: string;
  tags: string[];
  pexelsQuery: string;
  sourceUrl?: string; // 짤 원글 출처 (비전으로 추출한 실제 썰인 경우)
}

@Injectable()
export class ContentService {
  private readonly logger = new Logger(ContentService.name);
  private readonly client: Anthropic;
  private readonly openaiKey: string | null;

  constructor(private readonly config: ConfigService) {
    this.client = new Anthropic({
      apiKey: config.getOrThrow('ANTHROPIC_API_KEY'),
      timeout: 60_000,
    });
    this.openaiKey = config.get('OPENAI_API_KEY') ?? null;
  }

  // 이미지 URL → base64 다운로드 (커뮤니티 CDN은 Referer 필요 — 호스트별 설정)
  private downloadImageB64(url: string): Promise<string> {
    const referer = /dcinside/.test(url) ? 'https://m.dcinside.com/'
      : /bobaedream/.test(url) ? 'https://www.bobaedream.co.kr/'
      : /kakaocdn|tistory|daumcdn/.test(url) ? 'https://tistory.com/'
      : /pstatic|naver/.test(url) ? 'https://blog.naver.com/'
      : /ruliweb/.test(url) ? 'https://bbs.ruliweb.com/'
      : '';
    return new Promise((resolve, reject) => {
      https.get(url, { headers: { 'Referer': referer, 'User-Agent': 'Mozilla/5.0' } }, (res) => {
        if (res.statusCode !== 200) { res.resume(); return reject(new Error(`img ${res.statusCode}`)); }
        const chunks: Buffer[] = [];
        res.on('data', (d: Buffer) => chunks.push(d));
        res.on('end', () => resolve(Buffer.concat(chunks).toString('base64')));
      }).on('error', reject).setTimeout(15000, function (this: any) { this.destroy(); reject(new Error('img timeout')); });
    });
  }

  // OpenAI 비전으로 짤 1장 읽기 → 재밌는 썰이면 텍스트 반환, 아니면 null
  private async readZzal(imageUrl: string): Promise<string | null> {
    if (!this.openaiKey) return null;
    let b64: string;
    try { b64 = await this.downloadImageB64(imageUrl); } catch { return null; }
    const body = JSON.stringify({
      model: 'gpt-4o-mini',
      max_tokens: 600,
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: '이미지에 읽을 만한 한국어 텍스트(썰·에피소드·커뮤니티 글·대화 캡처)가 있으면, 그 본문 텍스트를 그대로 옮겨적어줘 (닉네임/조회수/날짜/UI 제외, 맞춤법만 교정). 텍스트가 거의 없는 순수 사진·그림짤이거나, 광고·정치·뉴스기사·혐오/음란 내용이면 그때만 정확히 "SKIP"이라고 답해. 애매하면 텍스트를 옮겨적는 쪽으로.' },
          { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${b64}` } },
        ],
      }],
    });
    try {
      const text = await new Promise<string>((resolve, reject) => {
        const req = https.request({
          hostname: 'api.openai.com', path: '/v1/chat/completions', method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${this.openaiKey}`, 'Content-Length': Buffer.byteLength(body) },
          timeout: 40000,
        }, (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (d: Buffer) => chunks.push(d));
          res.on('end', () => {
            try { resolve(JSON.parse(Buffer.concat(chunks).toString())?.choices?.[0]?.message?.content ?? ''); }
            catch { resolve(''); }
          });
        });
        req.on('timeout', () => { req.destroy(); reject(new Error('vision timeout')); });
        req.on('error', reject); req.write(body); req.end();
      });
      const clean = text.trim();
      if (!clean || /^SKIP/i.test(clean) || clean.length < 60) return null;
      return clean.slice(0, 900);
    } catch { return null; }
  }

  // 실제 썰 후보(텍스트 사이트 + 짤 비전) 수집 → "가장 웃긴 것" 선별 (Claude 랭킹)
  private async pickBestStory(
    realTexts: { text: string; sourceUrl: string }[],
    images: { imageUrl: string; postUrl: string }[],
  ): Promise<{ text: string; sourceUrl: string } | null> {
    // 1. 텍스트 썰(사이트)은 그대로 + 짤은 비전으로 읽어 후보에 합침 (병렬)
    const zzalResults = await Promise.all(
      images.slice(0, 12).map(async (img) => {
        const text = await this.readZzal(img.imageUrl);
        return text ? { text, sourceUrl: img.postUrl } : null;
      }),
    );
    const candidates = [
      ...realTexts,
      ...zzalResults.filter((c): c is { text: string; sourceUrl: string } => !!c),
    ];
    if (candidates.length === 0) return null;
    this.logger.log(`[실화] 후보 ${candidates.length}개(텍스트 ${realTexts.length} + 짤 ${candidates.length - realTexts.length}) → 가장 웃긴 것 선별`);
    if (candidates.length === 1) return candidates[0];

    // 2. Claude로 가장 웃긴 것 선별 (감동·정보·광고성 글 배제)
    try {
      const list = candidates.map((c, i) => `[${i}] ${c.text.slice(0, 220)}`).join('\n\n');
      const res = await this.client.messages.create({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 10,
        messages: [{ role: 'user', content: `${WINNING_FORMULA}\n\n위 공식 기준으로 다음 커뮤니티 글 중 유튜브 쇼츠 조회수가 가장 잘 나올 것의 번호만 답해. (웃김/반전·소름/감동/의외로 "끝까지 보게 되는" 것, 유명인·집단·반전 구조 우선) 광고·정치·단순정보성만 배제. 다 별로면 -1.\n\n${list}\n\n번호만:` }],
      });
      const txt = res.content[0].type === 'text' ? res.content[0].text : '';
      const idx = parseInt((txt.match(/-?\d+/) || ['0'])[0], 10);
      if (idx >= 0 && idx < candidates.length) {
        this.logger.log(`[실화] ${candidates.length}개 중 [${idx}] 선택 (가장 웃김)`);
        return candidates[idx];
      }
      if (idx === -1) { this.logger.log('[실화] 웃긴 썰 없음 → 폴백'); return null; }
    } catch (e) {
      this.logger.warn(`[실화] 선별 실패, 첫 후보 사용: ${e instanceof Error ? e.message : e}`);
    }
    return candidates[0];
  }

  // 실제 썰들(텍스트 + 짤 비전) → 제목·요약 붙인 "후보 N개" 생성 (승인 큐용)
  async collectStoryCandidates(
    realTexts: { text: string; sourceUrl: string; source?: string }[],
    images: { imageUrl: string; postUrl: string }[],
    topN = 7,
    usedTitles: string[] = [], // 이미 업로드·큐에 있는 썰 제목 — 같은 이야기(다른 출처·다른 문장) 재선별 방지
    analyticsHints = '',       // 분석 에이전트의 제목 패턴·지침 — 선별·제목 작성에 반영
  ): Promise<{ title: string; summary: string; storyText: string; sourceUrl: string; source: string }[]> {
    // 짤 비전 추출 합치기 (출처는 글 URL의 도메인)
    const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^(www|m)\./, ''); } catch { return '커뮤니티 짤'; } };
    const zzalResults = await Promise.all(
      images.slice(0, 12).map(async (img) => {
        const text = await this.readZzal(img.imageUrl);
        return text ? { text, sourceUrl: img.postUrl, source: hostOf(img.postUrl) } : null;
      }),
    );
    const pool = [
      ...realTexts.map((r) => ({ ...r, source: r.source ?? '검색' })),
      ...zzalResults.filter((c): c is { text: string; sourceUrl: string; source: string } => !!c),
    ];
    if (pool.length === 0) return [];

    // Claude로 가장 웃긴 topN개 선별 + 각 제목/요약 생성 (한 번의 호출)
    const list = pool.map((c, i) => `[${i}] ${c.text.slice(0, 260)}`).join('\n\n');
    const prompt = `다음은 커뮤니티 실제 썰 ${pool.length}개입니다. 유튜브 쇼츠로 조회수가 잘 나올 것 최대 ${topN}개를 골라주세요.

${WINNING_FORMULA}

판단 기준(위 공식 우선, 아래 중 하나라도 강하면 선택): 웃김 / 반전·소름 / 감동·뭉클 / 의외의 사실 — "끝까지 보게 되는" 썰.
광고·정치·맛집홍보·단순정보 나열, 그리고 도박(토토·카지노·베팅)·마약·불법 소재는 제외 (광고 부적합·추천 불리). 제목은 위 공식을 따라 지을 것.${analyticsBlock(analyticsHints)}${usedTitles.length > 0 ? `

⛔ 아래는 이미 업로드했거나 업로드 대기 중인 썰입니다. **같은 이야기(같은 인물·같은 사건)면 출처·문장·제목이 달라도 절대 고르지 마세요.**
${usedTitles.slice(0, 80).map((t) => `- ${t}`).join('\n')}` : ''}

${list}

각 선택에 대해 JSON 배열로만 응답:
[{"index": 원본번호, "title": "30자 이내 흥미로운 제목", "summary": "한 줄 요약(재미 포인트)"}]`;
    try {
      const res = await this.client.messages.create({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 1500,
        messages: [{ role: 'user', content: prompt }],
      });
      const txt = res.content[0].type === 'text' ? res.content[0].text : '';
      // 첫 '[' 부터 괄호 균형이 맞는 ']' 까지만 잘라냄 (Claude가 배열 뒤에 설명 붙여도 안전)
      const start = txt.indexOf('[');
      if (start < 0) return [];
      let depth = 0, end = -1;
      for (let i = start; i < txt.length; i++) {
        if (txt[i] === '[') depth++;
        else if (txt[i] === ']') { depth--; if (depth === 0) { end = i; break; } }
      }
      if (end < 0) return [];
      const picks = JSON.parse(txt.slice(start, end + 1)) as { index: number; title: string; summary: string }[];
      const out = picks
        .filter((p) => pool[p.index])
        .map((p) => ({
          title: p.title,
          summary: p.summary,
          storyText: pool[p.index].text,
          sourceUrl: pool[p.index].sourceUrl,
          source: pool[p.index].source,
        }));
      this.logger.log(`[후보] ${pool.length}개 중 ${out.length}개 후보 생성`);
      return out;
    } catch (e) {
      this.logger.warn(`[후보] 생성 실패: ${e instanceof Error ? e.message : e}`);
      return [];
    }
  }

  // 승인된 후보의 썰 텍스트 → 영상 콘텐츠 (공개 메서드)
  async generateFromApprovedStory(storyText: string, sourceUrl: string, recentTitles: string[] = [], analyticsHints = ''): Promise<GeneratedContent> {
    return this.generateFromRealStory(storyText, sourceUrl, recentTitles, analyticsHints);
  }

  // 모음 모드 — 승인 후보 여러 개를 하나의 "썰 모음" 나레이션으로 엮음 (내용 각색 금지)
  async generateCompilationStory(stories: { text: string; sourceUrl?: string }[], recentTitles: string[] = [], analyticsHints = ''): Promise<GeneratedContent> {
    const n = stories.length;
    const storyBlocks = stories.map((s, i) => `=== 썰 ${i + 1} ===\n${s.text}`).join('\n\n');
    const avoid = recentTitles.length > 0
      ? `\n(최근 업로드와 소재 겹치면 안 됨: ${recentTitles.slice(0, 8).join(' / ')})`
      : '';
    const prompt = `다음은 실제 커뮤니티에서 인기였던 짧은 썰 ${n}개입니다 (일부 OCR 오타 있을 수 있음).
이걸 하나의 유튜브 쇼츠 "웃긴 썰 모음" 영상 나레이션으로 엮으세요.

${storyBlocks}

규칙:
1. 각 썰의 내용·반전·웃음 포인트를 **바꾸지 말 것**. 지어내기·과장 금지, OCR 오타만 교정.
2. 구성: 첫 문장부터 1번 썰의 가장 웃긴 포인트로 바로 시작(인트로 인사 금지) → 썰 하나씩 번호로 구분해서 읽기.
3. 각 썰 시작에 "첫 번째" / "두 번째" / "세 번째"처럼 **구분 멘트**를 넣어 전환을 분명히.
4. 각 썰은 10~13초 분량, 상황→반전만. 전체 35~45초.
5. 구어체, 친구한테 카톡으로 썰 푸는 말투. 마지막은 "몇 번이 제일 웃겼어?" 한 줄로 끝 (고정 아웃트로 금지).
6. 제목: 30자 이내, "레전드 썰 모음 ㅋㅋ"류 궁금증 유발, #Shorts 미포함.${avoid}${analyticsBlock(analyticsHints)}

⚠️ script는 자막으로 표시 — 단어 사이 공백 필수.

JSON만 응답:
{
  "title": "30자 이내 제목 (예: 커뮤니티 레전드 썰 ${n}개 모음 ㅋㅋ)",
  "description": "영상 설명 (200~400자, 해시태그 7개+, #Shorts #쇼츠 #웃긴썰 #썰모음 #실화 필수)",
  "script": "35~45초 나레이션 (번호로 구분된 썰 ${n}개, 인트로 인사 없이 바로 시작, 구어체, 한국어 띄어쓰기)",
  "tags": ["웃긴썰","썰모음","공감썰","실화","레전드","Shorts","쇼츠"]
}`;
    const message = await this.client.messages.create({
      model: 'claude-opus-4-8', max_tokens: 2200,
      messages: [{ role: 'user', content: prompt }],
    });
    const text = message.content[0].type === 'text' ? message.content[0].text : '';
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch)
      throw new Error(`모음 변환 파싱 실패: ${text.slice(0, 150)}`);
    const cleaned = jsonMatch[0].replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
    let parsed: { title?: string; description?: string; script?: string; tags?: string[] };
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      parsed = JSON.parse(cleaned.replace(/:\s*"([\s\S]*?)(?<!\\)"/g, (_, v) => `: "${v.replace(/\n/g, '\\n').replace(/\t/g, ' ')}"`));
    }
    const sources = stories.map((s) => s.sourceUrl).filter((u): u is string => !!u);
    this.logger.log(`[모음] 썰 ${n}개 → 모음 콘텐츠 생성: "${parsed.title}"`);
    return {
      title: parsed.title ?? `커뮤니티 레전드 썰 ${n}개 모음 ㅋㅋ`,
      description: parsed.description ?? '',
      script: parsed.script ?? stories.map((s) => s.text).join('\n\n'),
      category: 'Funny Stories',
      tags: parsed.tags ?? ['웃긴썰', '썰모음', '실화', 'Shorts', '쇼츠'],
      pexelsQuery: 'funny story',
      sourceUrl: sources[0],
    };
  }

  getTodayCategory(): CategoryConfig {
    const daysSinceEpoch = Math.floor(Date.now() / 86_400_000);
    return ROTATING_CATEGORIES[daysSinceEpoch % ROTATING_CATEGORIES.length];
  }

  private pickSubTopic(category: CategoryConfig, recentTitles: string[]): string {
    // 한국어 어절에서 명사 루트 추출: "자전거로" → ["자전", "자전거", "자전거로"]
    const extractKeywords = (text: string): string[] => {
      const chunks = text.split(/[^가-힣]+/).filter((w) => w.length >= 2);
      const result = new Set<string>();
      for (const w of chunks) {
        result.add(w);
        for (let len = 2; len < Math.min(w.length, 5); len++) {
          result.add(w.slice(0, len));
        }
      }
      return [...result];
    };

    // 키워드 겹침 점수: 조사/어미 제거 후 명사 루트로 비교
    const overlapScore = (text: string): number => {
      const keywords = extractKeywords(text);
      return recentTitles.reduce((score, title) => {
        return score + keywords.filter((kw) => title.includes(kw)).length;
      }, 0);
    };

    // 테마별 로테이션: 최근에 사용된 테마 우선 배제
    const themedTopics = category.themedTopics;
    if (themedTopics && themedTopics.length > 0) {
      // 각 테마의 겹침 점수 = 해당 테마 키워드 vs 최근 제목
      const themedScores = themedTopics.map((tt) => {
        const themeScore = overlapScore(tt.topics.join(' '));
        return { theme: tt.theme, topics: tt.topics, themeScore };
      });

      // 겹침 점수 낮은 테마 우선
      themedScores.sort((a, b) => a.themeScore - b.themeScore);
      const minThemeScore = themedScores[0].themeScore;

      // 최소 점수 테마들 중에서 선택 (동점이면 여러 테마 후보)
      const bestThemes = themedScores.filter((t) => t.themeScore === minThemeScore);
      const chosenTheme = bestThemes[Math.floor(Math.random() * bestThemes.length)];

      // 선택된 테마 내에서 개별 주제 겹침 점수 최소인 것 선택
      const topicScored = chosenTheme.topics.map((t) => ({ t, score: overlapScore(t) }));
      const minTopicScore = Math.min(...topicScored.map((s) => s.score));
      const pool = topicScored.filter((s) => s.score === minTopicScore).map((s) => s.t);
      const chosen = pool[Math.floor(Math.random() * pool.length)];

      this.logger.log(
        `주제 선택: [${chosenTheme.theme}] "${chosen}" (테마점수:${minThemeScore}, 주제점수:${minTopicScore})`,
      );
      return chosen;
    }

    // 테마 없는 경우 폴백
    const scored = category.subTopics.map((t) => ({ t, score: overlapScore(t) }));
    const minScore = Math.min(...scored.map((s) => s.score));
    const pool = scored.filter((s) => s.score === minScore).map((s) => s.t);
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // Phase 1: Haiku로 스토리 컨셉 3개 기획 → Phase 2: Opus가 최선 선택해 완성
  // seeds(실제 커뮤니티 인기 소재)가 있으면 그걸 기반으로 기획 (generic 지어내기 방지)
  private async researchConcepts(
    category: CategoryConfig,
    subTopic: string,
    googleTrends: string[],
    seeds: string[] = [],
  ): Promise<string> {
    const trendBlock = googleTrends.length > 0
      ? `\n오늘 한국 트렌딩 키워드: ${googleTrends.slice(0, 8).join(', ')}`
      : '';

    const hasSeeds = seeds.length > 0;
    const sourceBlock = hasSeeds
      ? `실제 커뮤니티(디시 싱글벙글·보배드림·클리앙) 인기 글 소재 — 이 중 가장 웃긴 상황들을 골라 기획하세요:\n${seeds.slice(0, 8).map((s, i) => `${i + 1}. ${s}`).join('\n')}`
      : `소재: ${subTopic}`;

    const instruction = category.name === 'Funny Stories'
      ? (hasSeeds
          ? '위 실제 커뮤니티 소재 중 가장 웃긴 상황 3개를 골라, 각각 유튜브 쇼츠용 웃긴썰로 구체화하세요. 억지로 지어내지 말고 실제 소재의 황당 포인트를 살리세요.'
          : '웃긴썰 에피소드 3가지를 기획하세요. 각각 실제 있을 법한 황당하거나 공감되는 상황.')
      : '연애·커플 갈등 사연 3가지를 기획하세요. 양쪽 모두 이해되는, 판결이 팽팽한 상황.';

    const prompt = `한국 YouTube Shorts 콘텐츠 기획자입니다.
카테고리: ${category.name}
${sourceBlock}${trendBlock}

${instruction}

각각: situation(핵심 상황, 구체적 인물·장소), hook(첫 5초 훅 문장), twist(반전/결정적 장면)

JSON 배열만 응답:
[{"situation":"...","hook":"...","twist":"..."},{"situation":"...","hook":"...","twist":"..."},{"situation":"...","hook":"...","twist":"..."}]`;

    try {
      const res = await this.client.messages.create({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 800,
        messages: [{ role: 'user', content: prompt }],
      });
      const text = res.content[0].type === 'text' ? res.content[0].text : '';
      this.logger.log(`[Research] 컨셉 기획 완료 (${text.length}자)`);
      return text;
    } catch (e) {
      this.logger.warn(`[Research] 컨셉 기획 실패, 단일 프롬프트로 폴백: ${e}`);
      return '';
    }
  }

  /**
   * 스크립트를 N개 장면으로 나눠 각 장면의 영어 이미지 프롬프트 생성.
   * (AI 웹툰 일러스트용 — 장면이 나레이션 흐름에 맞게 순차 전개)
   */
  // 업로드 직후 남길 참여 유도 댓글 (실패 시 기본 질문)
  async engagementComment(title: string, script: string): Promise<string> {
    try {
      const res = await this.client.messages.create({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 150,
        messages: [{ role: 'user', content: `유튜브 쇼츠 "${title}"의 채널 주인으로서 영상 아래 첫 댓글을 하나 써줘.
대본: ${script.slice(0, 600)}
- 시청자가 자기 경험·의견을 답하고 싶어지는 짧은 질문 1개 (예: "여러분이라면 여기서 뭐라고 하셨을 것 같아요?")
- 40~80자, 반말 금지, 이모지 최대 1개, 해시태그·링크 금지
댓글 문장만 출력:` }],
      });
      const t = res.content[0]?.type === 'text' ? res.content[0].text : '';
      return cleanComment(t) ?? fallbackComment('story');
    } catch {
      return fallbackComment('story');
    }
  }

  async generateScenePrompts(script: string, category: string, count = 6): Promise<string[]> {
    const genre = category === '이거누구잘못임?' ? '연애·커플 갈등 사연' : category === '해외지식' ? '해외의 신기한 실제 현상·문화·기술 설명 (실제 대상·장소를 사실적으로)' : '웃긴·황당 일상썰';
    const prompt = `다음 한국어 ${genre} 나레이션을 ${count}개 장면으로 나눠서,
각 장면을 묘사하는 영어 이미지 생성 프롬프트를 만들어줘.

규칙:
- 순서대로 스토리 흐름을 따라갈 것 (도입→전개→반전→마무리)
- 각 프롬프트는 한 문장, 장면의 인물·행동·감정·배경을 구체적으로 (영어)
- 등장인물 외모를 일관되게 유지 (예: "young Korean office worker")
- 글자·말풍선 묘사 금지 (이미지에 텍스트가 들어가면 안 됨)

나레이션:
${script}

JSON 배열만 응답 (정확히 ${count}개):
["scene 1 english prompt", "scene 2 english prompt", ...]`;

    try {
      const res = await this.client.messages.create({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 1000,
        messages: [{ role: 'user', content: prompt }],
      });
      const text = res.content[0].type === 'text' ? res.content[0].text : '';
      const match = text.match(/\[[\s\S]*\]/);
      if (!match) throw new Error('JSON 배열 파싱 실패');
      const prompts = JSON.parse(match[0]) as string[];
      this.logger.log(`[Scene] 장면 프롬프트 ${prompts.length}개 생성`);
      return prompts.filter((p) => typeof p === 'string' && p.length > 0);
    } catch (e) {
      this.logger.warn(`[Scene] 장면 프롬프트 생성 실패: ${e}`);
      return [];
    }
  }

  // 비전으로 추출한 실제 썰을 "거의 그대로" 쇼츠 콘텐츠로 변환 (지어내기 금지)
  private async generateFromRealStory(storyText: string, sourceUrl: string, recentTitles: string[], analyticsHints = ''): Promise<GeneratedContent> {
    const avoid = recentTitles.length > 0
      ? `\n(최근 업로드와 소재 겹치면 안 됨: ${recentTitles.slice(0, 8).join(' / ')})`
      : '';
    const prompt = `다음은 실제 커뮤니티에서 인기였던 재밌는 썰입니다 (이미지에서 추출, OCR 오타 있을 수 있음).
이걸 유튜브 쇼츠용 1인칭 나레이션으로 **거의 그대로** 옮기세요.

=== 실제 썰 ===
${storyText}
=== 끝 ===

규칙:
1. 사실·흐름·반전·웃음 포인트는 **바꾸지 말 것**. 지어내기·과장 추가 금지. (반전과 무관한 부분 생략은 허용)
2. OCR 오타 교정 + TTS로 읽기 좋은 구어체로 다듬기.
3. 1인칭이 아니면 1인칭 관찰자 시점으로 자연스럽게 (단, 아래 금지 도입부는 쓰지 말 것).
4. 아래 [쇼츠 대본 규칙]을 반드시 따를 것.
5. 제목: 30자 이내, 궁금증 유발, "결말 충격"류 금지, #Shorts 미포함. 아래 공식을 따를 것.${avoid}

${WINNING_FORMULA}

${SHORTS_SCRIPT_RULES}${analyticsBlock(analyticsHints)}

⚠️ script는 자막으로 표시 — 단어 사이 공백 필수.

JSON만 응답:
{
  "title": "30자 이내 제목",
  "description": "영상 설명 (200~400자, 해시태그 7개+, #Shorts #쇼츠 #웃긴썰 #실화 필수)",
  "script": "180~260자(25~40초) 1인칭 나레이션 — 첫 문장 훅, 펀치라인으로 끝, 고정 아웃트로 금지, 한국어 띄어쓰기",
  "tags": ["웃긴썰","공감썰","실화","커뮤니티","사이다","Shorts","쇼츠"]
}`;

    const message = await this.client.messages.create({
      model: 'claude-opus-4-8', max_tokens: 1600,
      messages: [{ role: 'user', content: prompt }],
    });
    const text = message.content[0].type === 'text' ? message.content[0].text : '';
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error(`실제 썰 변환 파싱 실패: ${text.slice(0, 150)}`);
    const cleaned = jsonMatch[0].replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
    let parsed: Partial<GeneratedContent>;
    try { parsed = JSON.parse(cleaned); }
    catch {
      parsed = JSON.parse(cleaned.replace(/:\s*"([\s\S]*?)(?<!\\)"/g, (_, v) => `: "${v.replace(/\n/g, '\\n').replace(/\t/g, ' ')}"`));
    }
    this.logger.log(`[짤] 실제 썰 기반 콘텐츠 생성: "${parsed.title}"`);
    return {
      title: parsed.title ?? '웃긴 썰',
      description: parsed.description ?? '',
      script: parsed.script ?? storyText,
      category: 'Funny Stories',
      tags: parsed.tags ?? ['웃긴썰', '실화', 'Shorts', '쇼츠'],
      pexelsQuery: 'funny story',
      sourceUrl,
    };
  }

  async generateContent(
    categoryOverride?: string,
    recentTitles: string[] = [],
    googleTrends: string[] = [],
    analyticsHints = '',
    communitySeeds: { funny: string[]; judgment: string[] } = { funny: [], judgment: [] },
    zzalImages: { imageUrl: string; postUrl: string }[] = [],
    realTexts: { text: string; sourceUrl: string }[] = [],
  ): Promise<GeneratedContent> {
    // ── 하이브리드 1순위: 실제 커뮤니티 썰(텍스트 사이트 + 짤 비전) 중 가장 웃긴 것을 거의 그대로 사용 ──
    const isFunnyTarget = !categoryOverride || categoryOverride === 'Funny Stories';
    if (isFunnyTarget && (realTexts.length > 0 || zzalImages.length > 0)) {
      const best = await this.pickBestStory(realTexts, zzalImages);
      if (best) {
        return this.generateFromRealStory(best.text, best.sourceUrl, recentTitles);
      }
      this.logger.log('[실화] 쓸 만한 실제 썰 없음 → 기존 방식으로 폴백');
    }

    const categoryNames = CATEGORIES.map((c) => c.name).join(', ');
    const avoidList = recentTitles.length > 0
      ? `\n⚠️ 최근 업로드와 겹치지 말 것 (소재·장소·상황 레벨에서 중복 금지):\n${recentTitles.slice(0, 15).map((t) => `- ${t}`).join('\n')}`
      : '';
    const analyticsBlock = analyticsHints
      ? `\n\n📊 채널 성과 분석 참고 (위 규칙·금지어와 충돌하면 위 규칙이 우선 — 예: '결말 충격' 금지 유지):\n${analyticsHints}`
      : '';

    const useTrending = googleTrends.length > 0 && !categoryOverride;

    let prompt: string;
    if (useTrending) {
      this.logger.log(`트렌딩 기반 콘텐츠 생성 (${googleTrends.length}개 트렌드)`);
      prompt = `당신은 조회수 높은 유튜브 쇼츠 콘텐츠 전문 크리에이터입니다.

🔥 오늘 한국 Google 트렌딩 검색어 TOP:
${googleTrends.slice(0, 20).map((t, i) => `${i + 1}. ${t}`).join('\n')}

사용 가능한 카테고리: ${categoryNames}
${avoidList}${analyticsBlock}

위 트렌딩을 분석해서 가장 클릭률 높을 카테고리와 주제를 선택해 콘텐츠를 만들어줘.

JSON만 응답 (다른 텍스트 없이):
{
  "category": "카테고리명 (${categoryNames} 중 하나)",
  "title": "클릭 유도 제목 — 단어 사이 공백 필수 (최대 70자, #Shorts 포함, 예: '이 상황 진짜 실화임?? 결말 충격 😱 #Shorts')",
  "description": "영상 설명 (300~500자, 해시태그 7개+, #Shorts #쇼츠 필수)",
  "script": "45~60초 나레이션 — 단어 사이 공백 필수",
  "tags": ["태그1","태그2","태그3","태그4","태그5","Shorts","쇼츠"],
  "pexelsQuery": "3-5 English keywords for Pexels"
}`;
    } else {
      const category = categoryOverride
        ? (CATEGORIES.find((c) => c.name === categoryOverride) ?? this.getTodayCategory())
        : this.getTodayCategory();
      const subTopic = this.pickSubTopic(category, recentTitles);
      this.logger.log(`콘텐츠 생성: [${category.name}] ${subTopic}`);

      // Phase 1: Haiku로 스토리 컨셉 3개 먼저 기획 (실제 커뮤니티 소재 기반)
      const needsResearch = category.name === 'Funny Stories' || category.name === '이거누구잘못임?';
      const researchSeeds = category.name === 'Funny Stories' ? communitySeeds.funny
        : category.name === '이거누구잘못임?' ? communitySeeds.judgment : [];
      const rawConcepts = needsResearch ? await this.researchConcepts(category, subTopic, googleTrends, researchSeeds) : '';
      const conceptBlock = rawConcepts
        ? `\n\n🎯 기획된 스토리 컨셉 3가지 (가장 재미있는 것 하나를 선택해 완성):\n${rawConcepts}`
        : '';

      if (category.name === 'Funny Stories') {
        const hasSeeds = communitySeeds.funny.length > 0;
        const seedBlock = hasSeeds
          ? `\n\n🔥 오늘 실제 커뮤니티(디시·보배드림·클리앙 등) 인기 글 소재 — 이 중 **가장 웃긴 것 하나를 골라** 그 상황을 바탕으로 썰을 각색하세요 (문장 그대로 복사는 금지, 1인칭 썰로 재구성):\n${communitySeeds.funny.slice(0, 6).map((s, i) => `${i + 1}. ${s}`).join('\n')}`
          : '';
        // 실제 커뮤니티 소재가 있으면 그게 1순위, 없으면 generic 주제 힌트 사용
        const topicLine = hasSeeds
          ? `위 커뮤니티 인기 소재 중 하나를 골라 각색 (없으면 주제 힌트 참고: ${subTopic})`
          : `주제 힌트: ${subTopic}`;

        prompt = `당신은 유튜브 쇼츠에서 조회수 터지는 "웃긴썰 읽어주는 남자" 채널 운영자입니다.
${topicLine}${seedBlock}${conceptBlock}
${avoidList}

핵심 원칙:
1. 제목 규칙: 아래 7가지 패턴 중 하나를 선택 — 매번 다른 패턴으로 돌아가며 쓸 것
   - 패턴A: "[인물]이 [구체적 행동] [반전결과] ㅋㅋ"   예) "신입이 오타 하나로 인생역전 ㅋㅋ"
   - 패턴B: "[장소] [상황] 레전드"                    예) "PC방에서 생긴 일 진짜 레전드"
   - 패턴C: "[인물] 한 마디에 [결과] 썰"              예) "버스 기사님 한 마디에 온 버스 터진 썰"
   - 패턴D: "[인물]이 [행동]했는데 [황당결말] ㅋㅋㅋ"  예) "상사가 단톡에 잘못 보냈는데 팀 전체 침묵 ㅋㅋㅋ"
   - 패턴E: "[상황]인 줄 알았는데 반전"               예) "은행 온 줄 알았는데 반전 있었음"
   - 패턴F: "[장소/상황] 레전드 에피소드"             예) "편의점 알바 레전드 에피소드"
   - 패턴G: "이거 진짜 있었던 일임? [짧은 상황]"      예) "이거 진짜 있었던 일임? 직장 상사 반전"
   ⚠️ "결말 충격" / "결말 경악" / "어이상실" 절대 금지 (너무 남발됨)
2. 스크립트는 반드시 1인칭 시점 ("나", "저") — 단, 첫 문장은 아래 [쇼츠 대본 규칙]의 훅으로 시작
3. 친구한테 카톡으로 웃긴 일 전해주는 말투 (격식 없이, 생동감 있게)
4. 구체적인 디테일이 웃음 포인트: 금액·시간·대사·표정을 정확히 묘사
5. 반드시 반전 결말 있어야 함 — 시청자가 예상 못 한 결과
6. 아래 [쇼츠 대본 규칙]을 반드시 따를 것 (길이·훅·펀치라인·고정 아웃트로 금지)

${SHORTS_SCRIPT_RULES}

1인칭 시점 스크립트 예시:
"편의점 ATM 앞에서 30분째 안 나오는 아저씨가 있었어. 편의점 알바 중이었는데 아저씨가 '혹시 여기 ATM 있어요?' 하시길래 저쪽이라고 했거든. 근데 30분이 지나도 안 나오시는 거야. 가서 봤더니 ATM 앞에서 통화 중이신 거임. '어 나 지금 은행 왔어.' 아저씨… 여기 편의점인데요."

⚠️ script는 화면 자막으로 표시됩니다 — 모든 단어 사이에 반드시 공백을 포함하세요.

JSON만 응답 (다른 텍스트 절대 없이):
{
  "category": "Funny Stories",
  "title": "25~35자 제목 (위 5가지 패턴 중 하나 선택, '결말 충격'·'결말 경악'·'어이상실' 절대 금지, #Shorts 없이, 반드시 한국어 띄어쓰기 포함)",
  "description": "영상 설명 (300~500자, 해시태그 7개+, #Shorts #쇼츠 #웃긴썰 #공감썰 #실화 필수)",
  "script": "180~260자(25~40초) 나레이션. 1인칭. 첫 문장 훅. 짧은 문장. 대화 직접 인용. 펀치라인으로 끝 (고정 아웃트로 금지). 반드시 한국어 맞춤법 띄어쓰기 적용.",
  "tags": ["웃긴썰","공감썰","실화","황당","반전썰","Shorts","쇼츠"],
  "pexelsQuery": "3-5 English Pexels keywords matching the scene (e.g. office coworkers laughing, convenience store, surprise reaction)"
}`;

      } else if (category.name === '이거누구잘못임?') {
        const seedBlock = communitySeeds.judgment.length > 0
          ? `\n\n🔥 오늘 커뮤니티 핫 판결 주제 (참고만):\n${communitySeeds.judgment.slice(0, 3).map((s) => `- ${s}`).join('\n')}`
          : '';

        prompt = `당신은 유튜브 쇼츠에서 조회수 터지는 "이거누구잘못임?" 연애/커플 판결 채널 운영자입니다.
주제 힌트: ${subTopic}${seedBlock}${conceptBlock}
${avoidList}

핵심 원칙:
1. 반드시 연애·커플·썸 소재 — 직장 갈등, 친구 갈등은 금지 (시청자 투표가 안 됨)
2. 제목: "[구체적 상황 숫자 or 감정 단어] 이거 누구잘못임? ⚖️" — 상황이 즉시 그려져야 함
   예) "3년 사귀고 깜짝 이별 통보한 남친 이거 누구잘못임? ⚖️"
   예) "데이트 10번 중 9번 내가 냈는데 이거 누구잘못임? ⚖️"
3. 스크립트 구조: ① 내 상황 설명(20초) → ② 상대방 입장도 소개(15초) → ③ 팽팽한 판결 요청(10초)
4. 상대방도 이해는 됨 — 일방적 피해자/악당 구도 금지, 판결 어렵게 만들기
5. 마무리 필수: "댓글로 판결해주세요! 내 편이면 👍, 상대 편이면 💬 달아줘요"
6. 55~65초 분량

스크립트 예시:
"야 나 진짜 이게 맞는건지 모르겠어서. 남자친구랑 사귄 지 2년 됐는데, 걔가 갑자기 '우리 잠깐 거리 두자'는 거야. 이유가 뭐냐고 했더니 '요즘 내가 너무 힘들어서'라는 거야. 근데 저는 힘들다는 거 한마디도 없었거든요. 사실 걔 사정 알면 이해는 돼. 직장 스트레스가 진짜 심하긴 한데... 근데 갑자기 거리 두자고 하면 저는 어떻게 해야 해요? 진짜 판단 어려운데. 내 편이면 👍, 남자친구 편이면 💬 달아주세요!"

예시 제목 (35자 이내):
- "말도 없이 거리두자는 남친 이거 누구잘못임? ⚖️"
- "사귀고 2년 내내 내가 연락 먼저 이거 누구잘못임? ⚖️"

⚠️ script는 화면 자막으로 표시됩니다 — 모든 단어 사이에 반드시 공백을 포함하세요.

JSON만 응답 (다른 텍스트 절대 없이):
{
  "category": "이거누구잘못임?",
  "title": "35자 이내 제목 (구체적 연애 상황 + '이거 누구잘못임? ⚖️', #Shorts 없이, 반드시 한국어 띄어쓰기 포함)",
  "description": "영상 설명 (300~500자, 해시태그 7개+, #Shorts #쇼츠 #연애 #커플 #이거누구잘못임 #판결 필수)",
  "script": "55~65초 나레이션. 1인칭. 상황(20초)→상대입장(15초)→판결요청(10초) 구조. 마무리 반드시 '댓글로 판결해주세요! 내 편이면 👍, 상대 편이면 💬 달아줘요'. 반드시 한국어 맞춤법 띄어쓰기 적용.",
  "tags": ["이거누구잘못임","연애","커플","판결","연애갈등","Shorts","쇼츠"],
  "pexelsQuery": "3-5 English Pexels keywords (e.g. couple argument, relationship conflict, dating discussion)"
}`;

      } else {
        // 유익한영상
        prompt = `당신은 한국 직장인·2030을 위한 유튜브 쇼츠 크리에이터입니다.
카테고리: ${category.name} / 주제: ${subTopic}
${avoidList}${analyticsBlock}

타깃: 대한민국 직장인·사회초년생 — 한국 실정에 맞는 꿀팁만 다룰 것

제목 공식 (반드시 적용):
- 재테크/절약: "[구체적 금액] [기간] 아끼는 법 몰랐으면 손해" 또는 "직장인 [N]% 모르는 [제도명]"
  예) "연말정산 때 환급 30만원 더 받는 법 몰랐으면 손해"
  예) "신입사원 80% 모르는 퇴직연금 D형 비밀"
- 심리/행동: "이거 하면 [긍정 결과], 안 하면 [손해]"
  예) "이 말 습관 고치면 직장에서 인정받음"
- 생활정보: "[상황] 이렇게 하면 [금액/시간] 줄어듦"
  예) "카드 포인트 이렇게 쓰면 연 15만원 돌아옴"

스크립트 규칙:
- 첫 문장: 한국 직장인이 공감할 상황으로 시작 ("월급날 통장 바로 빠져나가는 거 보셨죠?")
- 구체적 한국 제도명·금액·비율 2개 이상 포함 (ISA, 연말정산, 퇴직연금 등)
- 번호매기기 절대 금지
- 마지막 문장: "이런 꿀팁 더 알고 싶으면 댓글로 알려주세요! 좋아요와 구독 부탁드려요!"

스크립트 예시:
"카드값 나갈 때마다 포인트 쌓이는 거 알죠? 근데 대부분 그냥 사라져요. 현대카드 포인트를 항공 마일리지로 전환하면 2배로 쓸 수 있어요. 삼성카드는 네이버페이로 바꾸면 1포인트당 1.2원. 연간 15만 포인트면 18만원짜리 됩니다. 이런 꿀팁 더 알고 싶으면 댓글로 알려주세요! 좋아요와 구독 부탁드려요!"

⚠️ script는 화면 자막으로 표시됩니다 — 모든 단어 사이에 반드시 공백을 포함하세요.

JSON만 응답:
{
  "category": "유익한영상",
  "title": "30~40자 제목 (한국 직장인 공감 포인트 + 구체적 금액/제도명 포함, #Shorts 없이, 반드시 한국어 띄어쓰기 포함)",
  "description": "영상 설명 (300~500자, 해시태그 7개+, #Shorts #쇼츠 #재테크 #직장인꿀팁 필수)",
  "script": "45~55초 나레이션 (구어체, 한국 제도명·금액 2개+, 마지막 '이런 꿀팁 더 알고 싶으면 댓글로 알려주세요! 좋아요와 구독 부탁드려요!', 반드시 한국어 맞춤법 띄어쓰기 적용)",
  "tags": ["태그1","태그2","태그3","직장인꿀팁","재테크","Shorts","쇼츠"],
  "pexelsQuery": "3-5 English Pexels search keywords"
}`;
      }
    }

    const message = await this.client.messages.create({
      model: 'claude-opus-4-8',
      max_tokens: 1600,
      messages: [{ role: 'user', content: prompt }],
    });

    const text = message.content[0].type === 'text' ? message.content[0].text : '';
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error(`Claude 응답 파싱 실패: ${text.slice(0, 200)}`);

    // 제어 문자(탭·개행 제외)만 제거 — 공백(0x20)은 절대 제거하면 안 됨
    const cleaned = jsonMatch[0].replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
    let parsed: GeneratedContent;
    try {
      parsed = JSON.parse(cleaned) as GeneratedContent;
    } catch {
      const fixed = cleaned.replace(/:\s*"([\s\S]*?)(?<!\\)"/g, (_, v) =>
        `: "${v.replace(/\n/g, '\\n').replace(/\r/g, '').replace(/\t/g, ' ')}"`,
      );
      parsed = JSON.parse(fixed) as GeneratedContent;
    }
    const validCategory = CATEGORIES.find((c) => c.name === parsed.category)?.name ?? this.getTodayCategory().name;
    return { ...parsed, category: validCategory, pexelsQuery: parsed.pexelsQuery ?? validCategory.toLowerCase() };
  }
}
