// 자막 나누기 — 순수 함수 (caption-split.spec.ts로 테스트)
// 12/01 사용자 피드백: "김치찌개 만드 / 는법"처럼 말 중간에 끊김 → 문장 끝·절 경계(~는데, ~고, 쉼표)에서 끊고,
// 꾸미는 말("벌어지는", "해 질") 바로 뒤에서는 끊지 않음

const SENTENCE_END = /[.!?。！？…]+["'”’)]*$/;
// 절이 끝나는 연결어미·쉼표 — 여기서 끊으면 자연스러움
const CLAUSE_END = /(,|，|는데|은데|인데|던데|지만|니까|으니|면서|으며|거든|거든요|는데요|고|서|면|며|도록|듯이|자마자|어서|아서|해서)$/;
// 약한 경계 (해도·만들어·~라고 등) — 끊어도 무방
const WEAK_END = /(해도|어도|아도|라도|라고|다고|어|아|여)$/;
// 뒤 명사를 꾸미는 말(관형형·지시어) — 바로 뒤에서 끊으면 어색함 ("벌어지는 / 장관", "해 질 / 무렵")
// (이/을은 주격·목적격 조사와 겹쳐 제외 — "물이 / 압력을"은 자연스러운 경계)
const MODIFIER_END = /(던|한|할|될|질|된|운|적인|이란|라는|같은|이런|저런|그런|어떤|모든)$/;
// 는/은: 관형형("벌어지는")과 주제 조사("각자는")가 겹침 → 약하게만 피함
const AMBIG_END = /(는|은)$/;
const DETERMINER = /^(이|그|저|이런|저런|그런|어떤|모든|각|몇)$/;

const len = (ws: string[]) => ws.join('').length;

// 단어 배열을 words[i-1] 뒤에서 끊을 때의 비용 (작을수록 자연스러움)
function breakCost(words: string[], i: number, maxSide = Infinity): number {
  const left = len(words.slice(0, i));
  const right = len(words.slice(i));
  const leftDisp = words.slice(0, i).join(' ').length; // 화면 폭은 띄어쓰기 포함
  const rightDisp = words.slice(i).join(' ').length;
  const prev = words[i - 1];
  const next = words[i] ?? '';
  let cost = Math.abs(left - right) / 2;
  if (CLAUSE_END.test(prev)) cost -= 4;
  else if (WEAK_END.test(prev)) cost -= 2;
  else if (prev.length === 1 || (MODIFIER_END.test(prev) && !DETERMINER.test(next))) cost += 12;
  else if (AMBIG_END.test(prev) && !DETERMINER.test(next)) cost += 6;
  if (/게$/.test(prev) && /^(만들|하|되|해|했|됐|돼)/.test(next)) cost += 10; // "헷갈리게 / 만들어" 같은 한 덩어리
  if (/지$/.test(prev) && /^(못|않|말|마)/.test(next)) cost += 10; // "이기지 / 못하고" 부정 한 덩어리
  if (/^(수|것|거|때|줄|뿐|듯|만큼|정도)/.test(next) && next.length <= 3) cost += 6; // "할 / 수 있다", "따라 날 / 뿐인데" 의존명사 앞
  if (left < 4 || right < 4) cost += 8; // 너무 짧은 조각
  cost += 10 * (Math.max(0, leftDisp - maxSide) + Math.max(0, rightDisp - maxSide)); // 한 줄 넘침
  return cost;
}

// max = 한 자막의 화면 글자 수(띄어쓰기 포함) — 2줄 × 15자 안에 균형 있게 들어가도록 26
function splitPhrase(words: string[], max: number): string[][] {
  if (words.length <= 1 || words.join(' ').length <= max) return [words];
  let best = 1, bestCost = Infinity;
  for (let i = 1; i < words.length; i++) {
    const c = breakCost(words, i);
    if (c < bestCost) { bestCost = c; best = i; }
  }
  return [...splitPhrase(words.slice(0, best), max), ...splitPhrase(words.slice(best), max)];
}

// 어절 배열 → 자막 묶음(어절 인덱스 범위). 문장은 절대 섞지 않고, 긴 문장은 자연스러운 경계에서 나눔
export function groupCaptionWords(words: string[], max = 26): string[][] {
  const out: string[][] = [];
  let sentence: string[] = [];
  const flush = () => { if (sentence.length) out.push(...splitPhrase(sentence, max)); sentence = []; };
  for (const w of words) {
    sentence.push(w);
    if (SENTENCE_END.test(w)) flush();
  }
  flush();
  return out;
}

// 한 자막을 화면 줄로 — maxLine 넘으면 2줄, 같은 기준으로 끊는 위치 선택(길이 균형)
export function balanceLines(text: string, maxLine = 15): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (!words.length) return [];
  if (words.join(' ').length <= maxLine || words.length === 1) return [words.join(' ')];
  let best = 1, bestCost = Infinity;
  for (let i = 1; i < words.length; i++) {
    const c = breakCost(words, i, maxLine);
    if (c < bestCost) { bestCost = c; best = i; }
  }
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}
