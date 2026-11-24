// 일러스트 후처리 — 순수 함수 (postprocess.spec.ts로 테스트)
import sharp from 'sharp';

// 색 반전 스타일: 흰 배경·검은 선 → 어두운 회색 배경·밝은 회색 선
export const INVERTED_STYLES = new Set(['lineart-face-dark']);

// 순수 검정·순수 흰색은 대비가 너무 강해 눈이 아픔(11/17 사용자 피드백) → 회색 톤으로 압축
export const DARK_BG = 28;    // #1c1c1c
export const LIGHT_LINE = 205; // #cdcdcd

// 색 선화 반전 (11/25 샘플 2회로 다듬음):
//  ① 채도·밝기만으로 판정하면 칠 안 된 흰 얼굴·흰 셔츠도 배경으로 뒤집힘(얼굴 검게, 셔츠 얼룩)
//  → 테두리에서 이어진 밝은 무채색 영역만 배경(flood fill), 캐릭터 안쪽 흰 부분은 유지
//  ② 선을 전부 반전하면 눈동자까지 밝아져 어색 → 배경에서 LINE_REACH px 이내 선(외곽선·배경 위 사물)만 밝게, 얼굴 안 선은 그대로
export const BG_SAT = 30;      // 배경 후보: 채도 < 30 && 밝기 > BG_LUM
export const BG_LUM = 190;
export const LINE_REACH = 6;   // 외곽선 두께(1024px 기준 4~6px) 커버

export async function remapColorDark(img: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(img).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, N = W * H;
  const sat = (i: number) => Math.max(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]) - Math.min(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]);
  const lum = (i: number) => (data[i * 3] + data[i * 3 + 1] + data[i * 3 + 2]) / 3;

  // 1) 배경: 테두리에서 flood fill
  const bg = new Uint8Array(N);
  const stack: number[] = [];
  const push = (i: number) => { if (!bg[i] && sat(i) < BG_SAT && lum(i) > BG_LUM) { bg[i] = 1; stack.push(i); } };
  for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
  while (stack.length) {
    const i = stack.pop()!, x = i % W;
    if (x > 0) push(i - 1);
    if (x < W - 1) push(i + 1);
    if (i >= W) push(i - W);
    if (i < N - W) push(i + W);
  }

  // 2) 배경까지 거리 ≤ LINE_REACH (맨해튼, 2패스 거리 변환)
  const dist = new Uint16Array(N).fill(65535);
  for (let i = 0; i < N; i++) if (bg[i]) dist[i] = 0;
  for (let i = 0; i < N; i++) {
    const x = i % W;
    if (x > 0) dist[i] = Math.min(dist[i], dist[i - 1] + 1);
    if (i >= W) dist[i] = Math.min(dist[i], dist[i - W] + 1);
  }
  for (let i = N - 1; i >= 0; i--) {
    const x = i % W;
    if (x < W - 1) dist[i] = Math.min(dist[i], dist[i + 1] + 1);
    if (i < N - W) dist[i] = Math.min(dist[i], dist[i + W] + 1);
  }

  // 3) 배경 → 어두운 회색, 배경 근처 무채색 선 → 반전·압축(밝은 회색), 나머지(색 채움·안쪽 선·안쪽 흰색) 유지
  const a = (LIGHT_LINE - DARK_BG) / 255;
  for (let i = 0; i < N; i++) {
    if (bg[i]) { data[i * 3] = data[i * 3 + 1] = data[i * 3 + 2] = DARK_BG; continue; }
    if (dist[i] <= LINE_REACH && sat(i) < BG_SAT + 10 && lum(i) <= BG_LUM) {
      const v = Math.round((255 - lum(i)) * a + DARK_BG);
      data[i * 3] = data[i * 3 + 1] = data[i * 3 + 2] = v;
    }
  }
  return sharp(data, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
}

export async function postProcess(img: Buffer, style: string): Promise<Buffer> {
  if (style === 'lineart-color-inv') return remapColorDark(img);
  if (!INVERTED_STYLES.has(style)) return img;
  // 반전 후 0~255를 DARK_BG~LIGHT_LINE으로 선형 압축: out = in * a + b
  const a = (LIGHT_LINE - DARK_BG) / 255;
  // ⚠️ sharp는 한 파이프라인 안에서 linear를 negate보다 먼저 적용함 → 반드시 두 단계로 분리 (테스트로 확인)
  const inverted = await sharp(img).negate({ alpha: false }).png().toBuffer();
  return sharp(inverted).linear(a, DARK_BG).png().toBuffer();
}
