// 일러스트 후처리 — 순수 함수 (postprocess.spec.ts로 테스트)
import sharp from 'sharp';

// 색 반전 스타일: 흰 배경·검은 선 → 검정 배경·흰 선
export const INVERTED_STYLES = new Set(['lineart-face-dark']);

export async function postProcess(img: Buffer, style: string): Promise<Buffer> {
  if (!INVERTED_STYLES.has(style)) return img;
  return sharp(img).negate({ alpha: false }).png().toBuffer();
}
