// 일러스트 후처리 — 순수 함수 (postprocess.spec.ts로 테스트)
import sharp from 'sharp';

// 색 반전 스타일: 흰 배경·검은 선 → 어두운 회색 배경·밝은 회색 선
export const INVERTED_STYLES = new Set(['lineart-face-dark']);

// 순수 검정·순수 흰색은 대비가 너무 강해 눈이 아픔(11/17 사용자 피드백) → 회색 톤으로 압축
export const DARK_BG = 28;    // #1c1c1c
export const LIGHT_LINE = 205; // #cdcdcd

// 무채색 픽셀 판정 기준 (max-min 채널 차) — 이보다 작으면 배경·선(회색 계열)으로 보고 반전
// 11/25 샘플: 40이면 옅은 살구색 피부(채도 ~30)까지 반전돼 얼굴이 검게 나옴 → 24 (배경 노이즈는 10 미만)
export const GRAY_SAT = 24;

// 색 선화 반전: 흰 배경·검은 선·색 채움 → 무채색(배경·선)만 반전·압축, 색 채움은 유지
// (AI에 어두운 배경을 직접 시키면 칙칙·대비 약함 — 11/18 lineart-color-dark 미채택 사유)
export async function remapColorDark(img: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(img).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const a = (LIGHT_LINE - DARK_BG) / 255;
  for (let i = 0; i < data.length; i += 3) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    if (Math.max(r, g, b) - Math.min(r, g, b) >= GRAY_SAT) continue; // 색 채움 유지
    const v = Math.round((255 - (r + g + b) / 3) * a + DARK_BG);
    data[i] = data[i + 1] = data[i + 2] = v;
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } }).png().toBuffer();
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
