// 일러스트 후처리 — 순수 함수 (postprocess.spec.ts로 테스트)
import sharp from 'sharp';

// 색 반전 스타일: 흰 배경·검은 선 → 어두운 회색 배경·밝은 회색 선
export const INVERTED_STYLES = new Set(['lineart-face-dark']);

// 순수 검정·순수 흰색은 대비가 너무 강해 눈이 아픔(11/17 사용자 피드백) → 회색 톤으로 압축
export const DARK_BG = 28;    // #1c1c1c
export const LIGHT_LINE = 205; // #cdcdcd

export async function postProcess(img: Buffer, style: string): Promise<Buffer> {
  if (!INVERTED_STYLES.has(style)) return img;
  // 반전 후 0~255를 DARK_BG~LIGHT_LINE으로 선형 압축: out = in * a + b
  const a = (LIGHT_LINE - DARK_BG) / 255;
  // ⚠️ sharp는 한 파이프라인 안에서 linear를 negate보다 먼저 적용함 → 반드시 두 단계로 분리 (테스트로 확인)
  const inverted = await sharp(img).negate({ alpha: false }).png().toBuffer();
  return sharp(inverted).linear(a, DARK_BG).png().toBuffer();
}
